import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import { EventoNotificacao, IPublicadorNotificacao, TIPOS_NOTIFICACAO } from './publicador-notificacao.port';

export interface OpcoesSqsPublicadorNotificacao {
  filaUrl?: string;
  sqsClient?: Pick<SQSClient, 'send'>;
}

/**
 * Adaptador da porta IPublicadorNotificacao para a fila `notificacoes` (ElasticMQ, API do SQS).
 * Não usa decoradores do Nest: cada serviço cria com useFactory, sem depender de um SQSClient
 * injetável (foi o que derrubou a registro-api no PR #10).
 */
export class SqsPublicadorNotificacao implements IPublicadorNotificacao {
  private readonly filaUrl: string;
  private readonly sqsClient: Pick<SQSClient, 'send'>;

  constructor(opcoes: OpcoesSqsPublicadorNotificacao = {}) {
    this.filaUrl =
      opcoes.filaUrl ??
      process.env.FILA_NOTIFICACOES_URL ??
      'http://elasticmq:9324/000000000000/notificacoes';
    this.sqsClient =
      opcoes.sqsClient ??
      new SQSClient({
        endpoint: process.env.SQS_ENDPOINT ?? 'http://elasticmq:9324',
        region: process.env.SQS_REGION ?? 'elasticmq',
        // Quem publica costuma estar no meio de uma requisição (ex.: conclusão do registro):
        // uma fila travada não pode segurá-la. Estoura em poucos segundos e quem chama decide.
        requestHandler: { connectionTimeout: 2_000, requestTimeout: 3_000 },
        maxAttempts: 2,
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? 'x',
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? 'x',
        },
      });
  }

  async publicar(evento: EventoNotificacao): Promise<void> {
    validar(evento);
    await this.sqsClient.send(
      new SendMessageCommand({
        QueueUrl: this.filaUrl,
        MessageBody: JSON.stringify(evento),
        MessageAttributes: { tipo: { DataType: 'String', StringValue: evento.tipo } },
      }),
    );
  }
}

/** Falha cedo, em quem publica: um evento sem destinatário nunca vai virar e-mail. */
function validar(evento: EventoNotificacao): void {
  if (!evento.eventoId) throw new Error('Evento de notificação sem eventoId');
  if (!TIPOS_NOTIFICACAO.includes(evento.tipo)) {
    throw new Error(`Tipo de notificação desconhecido: ${String(evento.tipo)}`);
  }
  if (!evento.usuarioId && !evento.email) {
    throw new Error('Evento de notificação precisa de usuarioId ou email');
  }
}
