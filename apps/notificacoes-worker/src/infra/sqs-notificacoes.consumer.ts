import { DeleteMessageCommand, Message, ReceiveMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { EnviarNotificacaoUseCase } from '../aplicacao';
import { EventoNotificacao } from '../dominio';

/**
 * Consumidor da fila `notificacoes`, no molde do SqsCapturaConsumer do captura-worker.
 * Só apaga (confirma) a mensagem depois que o caso de uso terminou sem erro. Com erro,
 * a mensagem volta para a fila; no 3º recebimento o ElasticMQ a move para a notificacoes-dlq.
 */
@Injectable()
export class SqsNotificacoesConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SqsNotificacoesConsumer.name);
  private readonly sqsClient: SQSClient;
  private readonly filaUrl: string;
  private ativo = false;
  private promessaLoop: Promise<void> | null = null;

  constructor(
    private readonly enviarNotificacao: EnviarNotificacaoUseCase,
    @Optional() sqsClientCustomizado?: SQSClient,
  ) {
    this.filaUrl = process.env.FILA_NOTIFICACOES_URL ?? 'http://elasticmq:9324/000000000000/notificacoes';
    this.sqsClient =
      sqsClientCustomizado ??
      new SQSClient({
        endpoint: process.env.SQS_ENDPOINT ?? 'http://elasticmq:9324',
        region: process.env.SQS_REGION ?? 'elasticmq',
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? 'x',
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? 'x',
        },
      });
  }

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.iniciar();
  }

  iniciar(): void {
    if (this.ativo) return;
    this.ativo = true;
    this.logger.log(`Iniciando consumo da fila de notificações (${this.filaUrl})`);
    this.promessaLoop = this.executarLoop();
  }

  async onModuleDestroy(): Promise<void> {
    this.ativo = false;
    if (this.promessaLoop) {
      await this.promessaLoop.catch(() => undefined);
      this.promessaLoop = null;
    }
  }

  async processarMensagemUnica(mensagemSqs: Message): Promise<boolean> {
    if (!mensagemSqs.Body || !mensagemSqs.ReceiptHandle) return false;

    const evento = JSON.parse(mensagemSqs.Body) as EventoNotificacao;
    await this.enviarNotificacao.executar(evento);

    await this.sqsClient.send(
      new DeleteMessageCommand({ QueueUrl: this.filaUrl, ReceiptHandle: mensagemSqs.ReceiptHandle }),
    );
    return true;
  }

  private async executarLoop(): Promise<void> {
    while (this.ativo) {
      try {
        const resposta = await this.sqsClient.send(
          new ReceiveMessageCommand({ QueueUrl: this.filaUrl, MaxNumberOfMessages: 5, WaitTimeSeconds: 10 }),
        );
        for (const msg of resposta.Messages ?? []) {
          if (!this.ativo) break;
          try {
            await this.processarMensagemUnica(msg);
          } catch (erro) {
            this.logger.warn(
              `Notificação ${msg.MessageId ?? 'sem-id'} falhou; aguardando nova tentativa ou a notificacoes-dlq`,
              erro instanceof Error ? erro.message : String(erro),
            );
          }
        }
      } catch (erro) {
        if (!this.ativo) break;
        this.logger.error('Erro ao consultar a fila de notificações no ElasticMQ', erro);
        await new Promise((resolve) => setTimeout(resolve, 2_000));
      }
    }
  }
}
