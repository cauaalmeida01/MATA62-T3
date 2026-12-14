import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Inject, Injectable, Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import { Browser, BrowserContext, chromium, Page } from 'playwright';
import {
  FalhaCapturaError,
  IMotorCaptura,
  IValidadorUrlSegura,
  OpcoesCaptura,
  ResultadoCaptura,
  VALIDADOR_URL_SEGURA_WORKER,
} from '../dominio';

const VIEWPORT_PADRAO = { width: 1366, height: 768 };
const USER_AGENT_PADRAO =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) VeriditBot/1.0 Chrome/131.0.0.0 Safari/537.36';
const DURACAO_MAXIMA_VIDEO_PADRAO_S = 30;
const INTERVALO_SCROLL_PADRAO_MS = 400;
const PASSO_SCROLL_PX = Math.round(VIEWPORT_PADRAO.height * 0.6);

export interface ConfiguracaoVideoMotor {
  duracaoMaximaMs?: number;
  intervaloScrollMs?: number;
  lancarBrowser?: () => Promise<Browser>;
}

@Injectable()
export class PlaywrightVideoMotorCaptura implements IMotorCaptura, OnModuleDestroy {
  private readonly logger = new Logger(PlaywrightVideoMotorCaptura.name);
  private browser: Browser | null = null;
  private readonly timeoutMs: number;
  private readonly duracaoMaximaMs: number;
  private readonly intervaloScrollMs: number;
  private readonly lancarBrowserCustomizado?: () => Promise<Browser>;

  constructor(
    @Optional()
    @Inject(VALIDADOR_URL_SEGURA_WORKER)
    private readonly validadorUrlSegura?: IValidadorUrlSegura,
    @Optional()
    configuracao?: ConfiguracaoVideoMotor,
  ) {
    this.timeoutMs = Number(process.env.CAPTURA_TIMEOUT_MS ?? 30_000);
    const duracaoEnv = Number(process.env.DURACAO_MAXIMA_VIDEO_S);
    const duracaoSegundos =
      Number.isFinite(duracaoEnv) && duracaoEnv > 0 ? duracaoEnv : DURACAO_MAXIMA_VIDEO_PADRAO_S;
    this.duracaoMaximaMs = configuracao?.duracaoMaximaMs ?? duracaoSegundos * 1000;
    this.intervaloScrollMs = configuracao?.intervaloScrollMs ?? INTERVALO_SCROLL_PADRAO_MS;
    this.lancarBrowserCustomizado = configuracao?.lancarBrowser;
  }

  async capturar(opcoes: OpcoesCaptura): Promise<ResultadoCaptura> {
    const inicio = new Date();
    const pastaTemporaria = await fs.mkdtemp(
      join(tmpdir(), `veridit-captura-video-${opcoes.solicitacaoId}-`),
    );
    const caminhoHar = join(pastaTemporaria, 'rede.har');

    let contexto: BrowserContext | null = null;

    try {
      const browser = await this.obterBrowser();

      // Contexto limpo e isolado por sessão com gravação de vídeo e HAR
      contexto = await browser.newContext({
        viewport: VIEWPORT_PADRAO,
        userAgent: USER_AGENT_PADRAO,
        ignoreHTTPSErrors: false,
        recordVideo: {
          dir: pastaTemporaria,
          size: VIEWPORT_PADRAO,
        },
        recordHar: {
          path: caminhoHar,
          mode: 'minimal',
        },
      });

      // Intercepta sub-requisições para impedir redirecionamentos ou sub-recursos SSRF
      if (this.validadorUrlSegura) {
        const validador = this.validadorUrlSegura;
        await contexto.route('**/*', async (rota) => {
          const urlRequisicao = rota.request().url();
          if (urlRequisicao.startsWith('data:') || urlRequisicao.startsWith('blob:')) {
            await rota.continue();
            return;
          }
          try {
            await validador.validar(urlRequisicao);
            await rota.continue();
          } catch (erro) {
            this.logger.warn(`Sub-requisição bloqueada por anti-SSRF: ${urlRequisicao}`);
            await rota.abort('accessdenied');
            if (
              rota.request().isNavigationRequest() &&
              rota.request().frame() === rota.request().frame()?.page().mainFrame()
            ) {
              throw erro;
            }
          }
        });
      }

      const pagina = await contexto.newPage();
      const inicioGravacaoMs = Date.now();
      const video = pagina.video();

      const resposta = await pagina.goto(opcoes.url, {
        waitUntil: 'networkidle',
        timeout: this.timeoutMs,
      });

      const statusHttp = resposta ? resposta.status() : null;
      const urlFinal = pagina.url();

      if (this.validadorUrlSegura) {
        await this.validadorUrlSegura.validar(urlFinal);
      }

      await this.rolarGradualmente(pagina, inicioGravacaoMs);

      // Fecha o contexto antes de ler o .webm e o HAR para garantir gravação completa em disco
      await contexto.close();
      contexto = null;

      const caminhoVideo = await this.resolverCaminhoVideo(video, pastaTemporaria);
      if (!caminhoVideo) {
        throw new Error('Arquivo de vídeo .webm não foi gerado pelo Playwright');
      }

      const videoBuffer = await fs.readFile(caminhoVideo);
      if (videoBuffer.length === 0) {
        throw new Error('Arquivo de vídeo .webm gerado está vazio');
      }

      let harBuffer: Buffer;
      try {
        harBuffer = await fs.readFile(caminhoHar);
      } catch {
        harBuffer = Buffer.from(
          JSON.stringify({
            log: {
              version: '1.2',
              creator: { name: 'Veridit-Playwright-Video', version: '1.0' },
              entries: [],
            },
          }),
          'utf8',
        );
      }

      const fim = new Date();

      return {
        inicio,
        fim,
        urlFinal,
        statusHttp,
        userAgent: USER_AGENT_PADRAO,
        viewport: VIEWPORT_PADRAO,
        arquivos: [
          {
            nome: 'captura.webm',
            tipo: 'VIDEO',
            mimeType: 'video/webm',
            conteudo: videoBuffer,
          },
          {
            nome: 'rede.har',
            tipo: 'HAR',
            mimeType: 'application/har+json',
            conteudo: harBuffer,
          },
        ],
      };
    } catch (erro) {
      if (erro instanceof Error && erro.name === 'UrlInvalidaOuBloqueadaWorkerError') {
        throw erro;
      }
      const detalhe = erro instanceof Error ? erro.message : String(erro);
      throw new FalhaCapturaError(
        `Falha na captura de vídeo Playwright para ${opcoes.url}: ${detalhe}`,
      );
    } finally {
      if (contexto) {
        await contexto.close().catch(() => undefined);
      }
      await fs.rm(pastaTemporaria, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private async rolarGradualmente(pagina: Page, inicioGravacaoMs: number): Promise<void> {
    const prazoFinal = inicioGravacaoMs + this.duracaoMaximaMs;

    while (Date.now() < prazoFinal) {
      const estado = await pagina.evaluate((passo) => {
        const alturaTotal = Math.max(
          document.body?.scrollHeight ?? 0,
          document.documentElement?.scrollHeight ?? 0,
        );
        const alturaVisivel = window.innerHeight || 768;
        const posicaoAntes = window.scrollY;
        const maximoScroll = Math.max(0, alturaTotal - alturaVisivel);

        if (posicaoAntes >= maximoScroll) {
          return { chegouAoFim: true };
        }

        window.scrollBy(0, passo);
        const posicaoDepois = window.scrollY;
        return {
          chegouAoFim: posicaoDepois >= maximoScroll || posicaoDepois === posicaoAntes,
        };
      }, PASSO_SCROLL_PX);

      const tempoRestante = prazoFinal - Date.now();
      if (tempoRestante <= 0) {
        break;
      }

      await pagina.waitForTimeout(Math.min(this.intervaloScrollMs, tempoRestante));

      if (estado.chegouAoFim) {
        break;
      }
    }
  }

  private async resolverCaminhoVideo(
    video: ReturnType<Page['video']>,
    pastaTemporaria: string,
  ): Promise<string | null> {
    if (video) {
      const caminho = await video.path().catch(() => null);
      if (caminho) {
        return caminho;
      }
    }

    const arquivos = await fs.readdir(pastaTemporaria).catch(() => [] as string[]);
    const webm = arquivos.find((nome) => nome.toLowerCase().endsWith('.webm'));
    return webm ? join(pastaTemporaria, webm) : null;
  }

  private async obterBrowser(): Promise<Browser> {
    if (this.browser && this.browser.isConnected()) {
      return this.browser;
    }

    this.browser = this.lancarBrowserCustomizado
      ? await this.lancarBrowserCustomizado()
      : await chromium.launch({
          headless: true,
          args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
        });
    return this.browser;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.browser) {
      await this.browser.close().catch(() => undefined);
      this.browser = null;
    }
  }
}
