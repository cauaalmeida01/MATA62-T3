import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import { ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  AcessoNegado,
  CreditosInsuficientes,
  FiltroErrosDominio,
  RecursoNaoEncontrado,
  RegraDeNegocioViolada,
} from '@app/compartilhado';
import { RegistroDatabaseService } from '@app/infra';
import { ConsultarSolicitacaoUseCase, CriarSolicitacaoUseCase } from './aplicacao';
import {
  assinarJwtHs256,
  JwtAuthGuard,
  SolicitacoesController,
  verificarJwtHs256,
} from './apresentacao';
import {
  CREDITOS_CLIENT,
  FILA_CAPTURA_PUBLISHER,
  ICreditosClient,
  IFilaCapturaPublisher,
  ISolicitacaoRepository,
  IValidadorUrlSegura,
  ModoCaptura,
  SOLICITACAO_REPOSITORY,
  SolicitacaoRegistro,
  UrlInvalidaOuBloqueadaError,
  VALIDADOR_URL_SEGURA,
} from './dominio';
import {
  DnsValidadorUrlSegura,
  PostgresSolicitacaoRepository,
  SqsFilaCapturaPublisher,
} from './infra';

describe('SolicitacaoRegistro (Entidade de Domínio)', () => {
  it('cria uma nova solicitação com status PENDENTE e transiciona corretamente', () => {
    const solicitacao = SolicitacaoRegistro.criarNova({
      id: '11111111-1111-4111-8111-111111111111',
      userId: '22222222-2222-4222-8222-222222222222',
      url: ' https://exemplo.com/post ',
      titulo: ' Post de Teste ',
      modo: 'TELA',
      reservaId: '33333333-3333-4333-8333-333333333333',
    });

    expect(solicitacao.status).toBe('PENDENTE');
    expect(solicitacao.url).toBe('https://exemplo.com/post');
    expect(solicitacao.titulo).toBe('Post de Teste');
    expect(solicitacao.pertenceAoUsuario('22222222-2222-4222-8222-222222222222')).toBe(true);
    expect(solicitacao.pertenceAoUsuario('outro')).toBe(false);

    solicitacao.iniciarProcessamento();
    expect(solicitacao.status).toBe('PROCESSANDO');

    solicitacao.concluir();
    expect(solicitacao.status).toBe('CONCLUIDA');
    expect(() => solicitacao.falhar('erro')).toThrow(RegraDeNegocioViolada);
  });

  it('impede concluir solicitação que já falhou', () => {
    const solicitacao = SolicitacaoRegistro.criarNova({
      id: '11111111-1111-4111-8111-111111111111',
      userId: '22222222-2222-4222-8222-222222222222',
      url: 'https://exemplo.com/post',
      titulo: 'Post',
      modo: 'TELA',
      reservaId: '33333333-3333-4333-8333-333333333333',
    });

    solicitacao.falhar('Timeout na página');
    expect(solicitacao.status).toBe('FALHOU');
    expect(solicitacao.ultimoErro).toBe('Timeout na página');
    expect(() => solicitacao.concluir()).toThrow(RegraDeNegocioViolada);
  });

  it('cria uma nova solicitação com modo VIDEO', () => {
    const solicitacao = SolicitacaoRegistro.criarNova({
      id: '11111111-1111-4111-8111-111111111111',
      userId: '22222222-2222-4222-8222-222222222222',
      url: 'https://exemplo.com/video',
      titulo: 'Vídeo probatório',
      modo: 'VIDEO',
      reservaId: '33333333-3333-4333-8333-333333333333',
    });

    expect(solicitacao.modo).toBe('VIDEO');
    expect(solicitacao.status).toBe('PENDENTE');
  });

  it.each(['AUDIO', 'video', 'tela', '', 'PDF'])(
    'rejeita modo de captura inválido no domínio: %s',
    (modoInvalido) => {
      expect(() =>
        SolicitacaoRegistro.criarNova({
          id: '11111111-1111-4111-8111-111111111111',
          userId: '22222222-2222-4222-8222-222222222222',
          url: 'https://exemplo.com/post',
          titulo: 'Post',
          modo: modoInvalido as ModoCaptura,
          reservaId: '33333333-3333-4333-8333-333333333333',
        }),
      ).toThrow(RegraDeNegocioViolada);
    },
  );
});

describe('DnsValidadorUrlSegura (Política Anti-SSRF)', () => {
  it('permite URLs http/https que resolvem para IP público', async () => {
    const validador = new DnsValidadorUrlSegura(async () => [{ address: '93.184.216.34', family: 4 }]);
    await expect(validador.validar('https://example.com/artigo')).resolves.toBeUndefined();
  });

  it.each([
    'ftp://example.com/arquivo',
    'file:///etc/passwd',
    'http://localhost:3000/api/health',
    'http://postgres:5432',
    'http://elasticmq:9324',
    'http://rustfs:9000',
    'http://creditos-api:3000/api/internal/reservas',
    'http://evidencia-api:3000/api/internal/evidencias',
    'http://127.0.0.1:8080',
    'http://10.0.0.15/painel',
    'http://172.16.5.4/admin',
    'http://172.31.255.1/admin',
    'http://192.168.1.1/router',
    'http://169.254.169.254/latest/meta-data/',
    'http://0.0.0.0/',
    'http://[::1]:3000/',
    'http://[fc00::1]/',
    'http://[fe80::1]/',
    'http://[::ffff:127.0.0.1]/',
  ])('bloqueia URL insegura ou interna: %s', async (urlBloqueada) => {
    const validador = new DnsValidadorUrlSegura(async () => [{ address: '93.184.216.34', family: 4 }]);
    await expect(validador.validar(urlBloqueada)).rejects.toThrow(UrlInvalidaOuBloqueadaError);
  });

  it('bloqueia domínio externo que resolve via DNS para IP privado (DNS Rebinding / SSRF)', async () => {
    const validador = new DnsValidadorUrlSegura(async () => [{ address: '10.10.0.5', family: 4 }]);
    await expect(validador.validar('https://atacante.exemplo.com')).rejects.toThrow(
      UrlInvalidaOuBloqueadaError,
    );
  });
});

describe('CriarSolicitacaoUseCase e ConsultarSolicitacaoUseCase', () => {
  let validadorUrl: jest.Mocked<IValidadorUrlSegura>;
  let creditosClient: jest.Mocked<ICreditosClient>;
  let repositorio: jest.Mocked<ISolicitacaoRepository>;
  let filaPublisher: jest.Mocked<IFilaCapturaPublisher>;
  let criarUseCase: CriarSolicitacaoUseCase;
  let consultarUseCase: ConsultarSolicitacaoUseCase;

  const memoria = new Map<string, SolicitacaoRegistro>();

  beforeEach(() => {
    memoria.clear();
    validadorUrl = {
      validar: jest.fn().mockResolvedValue(undefined),
    };
    creditosClient = {
      reservarCredito: jest.fn().mockResolvedValue({
        reservaId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      }),
      liberarReserva: jest.fn().mockResolvedValue(undefined),
    };
    repositorio = {
      criar: jest.fn(async (s) => {
        memoria.set(s.id, s);
      }),
      buscarPorId: jest.fn(async (id) => memoria.get(id) ?? null),
      atualizarStatus: jest.fn(async (id, status, erro) => {
        const atual = memoria.get(id);
        if (atual && status === 'FALHOU') {
          atual.falhar(erro ?? 'erro');
        }
      }),
      listarPendentesTravadas: jest.fn().mockResolvedValue([]),
    };
    filaPublisher = {
      publicarSolicitacao: jest.fn().mockResolvedValue(undefined),
    };

    criarUseCase = new CriarSolicitacaoUseCase(
      validadorUrl,
      creditosClient,
      repositorio,
      filaPublisher,
    );
    consultarUseCase = new ConsultarSolicitacaoUseCase(repositorio);
  });

  it('cria solicitação, reserva 1 crédito, grava como PENDENTE e publica mensagem v1 na fila', async () => {
    const resultado = await criarUseCase.executar({
      userId: '22222222-2222-4222-8222-222222222222',
      url: 'https://exemplo.com/post',
      titulo: 'Post ofensivo',
      modo: 'TELA',
    });

    expect(resultado.status).toBe('PENDENTE');
    expect(resultado.solicitacaoId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(validadorUrl.validar).toHaveBeenCalledWith('https://exemplo.com/post');
    expect(creditosClient.reservarCredito).toHaveBeenCalledWith({
      userId: '22222222-2222-4222-8222-222222222222',
      solicitacaoId: resultado.solicitacaoId,
      quantidade: 1,
    });
    expect(filaPublisher.publicarSolicitacao).toHaveBeenCalledWith(
      expect.objectContaining({
        versao: 1,
        solicitacaoId: resultado.solicitacaoId,
        reservaId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        userId: '22222222-2222-4222-8222-222222222222',
        url: 'https://exemplo.com/post',
        titulo: 'Post ofensivo',
        modo: 'TELA',
      }),
    );

    const consulta = await consultarUseCase.executar({
      solicitacaoId: resultado.solicitacaoId,
      userIdAutenticado: '22222222-2222-4222-8222-222222222222',
    });
    expect(consulta.status).toBe('PENDENTE');
    expect(consulta.url).toBe('https://exemplo.com/post');
    expect(consulta.modo).toBe('TELA');
  });

  it('cria solicitação em modo VIDEO, persiste e publica mensagem v1 com modo VIDEO na fila', async () => {
    const resultado = await criarUseCase.executar({
      userId: '22222222-2222-4222-8222-222222222222',
      url: 'https://exemplo.com/pagina-dinamica',
      titulo: 'Captura em vídeo',
      modo: 'VIDEO',
    });

    expect(resultado.status).toBe('PENDENTE');
    expect(filaPublisher.publicarSolicitacao).toHaveBeenCalledWith(
      expect.objectContaining({
        versao: 1,
        solicitacaoId: resultado.solicitacaoId,
        reservaId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        userId: '22222222-2222-4222-8222-222222222222',
        url: 'https://exemplo.com/pagina-dinamica',
        titulo: 'Captura em vídeo',
        modo: 'VIDEO',
      }),
    );

    const consulta = await consultarUseCase.executar({
      solicitacaoId: resultado.solicitacaoId,
      userIdAutenticado: '22222222-2222-4222-8222-222222222222',
    });
    expect(consulta.modo).toBe('VIDEO');
    expect(consulta.status).toBe('PENDENTE');
  });

  it('não reserva crédito se a validação anti-SSRF bloquear a URL', async () => {
    validadorUrl.validar.mockRejectedValueOnce(new UrlInvalidaOuBloqueadaError('SSRF bloqueado'));

    await expect(
      criarUseCase.executar({
        userId: '22222222-2222-4222-8222-222222222222',
        url: 'http://127.0.0.1/admin',
        titulo: 'Local',
        modo: 'TELA',
      }),
    ).rejects.toThrow(UrlInvalidaOuBloqueadaError);

    expect(creditosClient.reservarCredito).not.toHaveBeenCalled();
    expect(repositorio.criar).not.toHaveBeenCalled();
    expect(filaPublisher.publicarSolicitacao).not.toHaveBeenCalled();
  });

  it('propaga CreditosInsuficientes (402) quando o usuário não possui saldo', async () => {
    creditosClient.reservarCredito.mockRejectedValueOnce(
      new CreditosInsuficientes('Sem créditos disponíveis'),
    );

    await expect(
      criarUseCase.executar({
        userId: '22222222-2222-4222-8222-222222222222',
        url: 'https://exemplo.com/post',
        titulo: 'Post',
        modo: 'TELA',
      }),
    ).rejects.toThrow(CreditosInsuficientes);

    expect(repositorio.criar).not.toHaveBeenCalled();
    expect(filaPublisher.publicarSolicitacao).not.toHaveBeenCalled();
  });

  it('libera reserva e marca como FALHOU se a publicação na fila falhar imediatamente', async () => {
    filaPublisher.publicarSolicitacao.mockRejectedValueOnce(new Error('ElasticMQ offline'));

    await expect(
      criarUseCase.executar({
        userId: '22222222-2222-4222-8222-222222222222',
        url: 'https://exemplo.com/post',
        titulo: 'Post',
        modo: 'TELA',
      }),
    ).rejects.toThrow('ElasticMQ offline');

    expect(repositorio.atualizarStatus).toHaveBeenCalledWith(
      expect.any(String),
      'FALHOU',
      'ElasticMQ offline',
    );
    expect(creditosClient.liberarReserva).toHaveBeenCalledWith(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    );
  });

  it('bloqueia consulta de solicitação pertencente a outro usuário com AcessoNegado (403)', async () => {
    const { solicitacaoId } = await criarUseCase.executar({
      userId: 'usuario-dono',
      url: 'https://exemplo.com/post',
      titulo: 'Post',
      modo: 'TELA',
    });

    await expect(
      consultarUseCase.executar({
        solicitacaoId,
        userIdAutenticado: 'usuario-invasor',
      }),
    ).rejects.toThrow(AcessoNegado);

    await expect(
      consultarUseCase.executar({
        solicitacaoId: 'nao-existe',
        userIdAutenticado: 'usuario-dono',
      }),
    ).rejects.toThrow(RecursoNaoEncontrado);
  });
});

describe('JwtAuthGuard', () => {
  it('valida token JWT HS256 e injeta o usuário na requisição', async () => {
    const segredo = 'segredo-teste';
    process.env.JWT_SECRET = segredo;
    const token = assinarJwtHs256(
      {
        sub: 'user-123',
        jti: 'jti-456',
        tipo: 'ADVOGADO',
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      segredo,
    );

    const payload = verificarJwtHs256(token, segredo);
    expect(payload.sub).toBe('user-123');

    const requisicao: { headers: { authorization?: string }; usuario?: unknown } = {
      headers: { authorization: `Bearer ${token}` },
    };
    const contexto = {
      switchToHttp: () => ({ getRequest: () => requisicao }),
    } as unknown as ExecutionContext;

    const guard = new JwtAuthGuard();
    await expect(guard.canActivate(contexto)).resolves.toBe(true);
    expect(requisicao.usuario).toEqual({
      id: 'user-123',
      sub: 'user-123',
      jti: 'jti-456',
      tipo: 'ADVOGADO',
    });
  });
});

describe('SqsFilaCapturaPublisher e PostgresSolicitacaoRepository (modo VIDEO)', () => {
  it('publica payload JSON com modo VIDEO na fila captura do ElasticMQ', async () => {
    const send = jest.fn().mockResolvedValue({});
    const publisher = new SqsFilaCapturaPublisher({ send } as unknown as SQSClient);

    await publisher.publicarSolicitacao({
      versao: 1,
      solicitacaoId: '11111111-1111-4111-8111-111111111111',
      reservaId: '33333333-3333-4333-8333-333333333333',
      userId: '22222222-2222-4222-8222-222222222222',
      url: 'https://exemplo.com/video',
      titulo: 'Registro em vídeo',
      modo: 'VIDEO',
      solicitadoEm: '2026-11-12T13:00:00.000Z',
    });

    expect(send).toHaveBeenCalledTimes(1);
    const comando = send.mock.calls[0][0] as SendMessageCommand;
    expect(comando).toBeInstanceOf(SendMessageCommand);
    expect(JSON.parse(comando.input.MessageBody ?? '{}')).toEqual({
      versao: 1,
      solicitacaoId: '11111111-1111-4111-8111-111111111111',
      reservaId: '33333333-3333-4333-8333-333333333333',
      userId: '22222222-2222-4222-8222-222222222222',
      url: 'https://exemplo.com/video',
      titulo: 'Registro em vídeo',
      modo: 'VIDEO',
      solicitadoEm: '2026-11-12T13:00:00.000Z',
    });
  });

  it('persiste e recupera solicitação em modo VIDEO no PostgresSolicitacaoRepository', async () => {
    const agora = new Date('2026-11-12T13:00:00.000Z');
    const solicitacao = SolicitacaoRegistro.criarNova({
      id: '11111111-1111-4111-8111-111111111111',
      userId: '22222222-2222-4222-8222-222222222222',
      url: 'https://exemplo.com/video',
      titulo: 'Registro em vídeo',
      modo: 'VIDEO',
      reservaId: '33333333-3333-4333-8333-333333333333',
      agora,
    });

    const query = jest
      .fn()
      .mockResolvedValueOnce({ rowCount: 1, rows: [] })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            id: solicitacao.id,
            user_id: solicitacao.userId,
            url: solicitacao.url,
            titulo: solicitacao.titulo,
            modo: 'VIDEO',
            status: 'PENDENTE',
            reserva_id: solicitacao.reservaId,
            ultimo_erro: null,
            criada_em: agora.toISOString(),
            atualizada_em: agora.toISOString(),
          },
        ],
      });

    const repo = new PostgresSolicitacaoRepository({ query } as unknown as RegistroDatabaseService);
    await repo.criar(solicitacao);
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('INSERT INTO registro.solicitacoes'),
      expect.arrayContaining(['VIDEO']),
    );

    const encontrada = await repo.buscarPorId(solicitacao.id);
    expect(encontrada).not.toBeNull();
    expect(encontrada?.modo).toBe('VIDEO');
  });
});

describe('POST /api/solicitacoes (validação HTTP de modo)', () => {
  const segredo = 'segredo-teste-http';
  let app: INestApplication;
  let baseUrl: string;
  let filaPublisher: jest.Mocked<IFilaCapturaPublisher>;
  let creditosClient: jest.Mocked<ICreditosClient>;
  let repositorio: jest.Mocked<ISolicitacaoRepository>;

  beforeAll(() => {
    process.env.JWT_SECRET = segredo;
  });

  beforeEach(async () => {
    const memoria = new Map<string, SolicitacaoRegistro>();
    creditosClient = {
      reservarCredito: jest.fn().mockResolvedValue({
        reservaId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      }),
      liberarReserva: jest.fn().mockResolvedValue(undefined),
    };
    repositorio = {
      criar: jest.fn(async (s) => {
        memoria.set(s.id, s);
      }),
      buscarPorId: jest.fn(async (id) => memoria.get(id) ?? null),
      atualizarStatus: jest.fn().mockResolvedValue(undefined),
      listarPendentesTravadas: jest.fn().mockResolvedValue([]),
    };
    filaPublisher = {
      publicarSolicitacao: jest.fn().mockResolvedValue(undefined),
    };

    const modulo = await Test.createTestingModule({
      controllers: [SolicitacoesController],
      providers: [
        JwtAuthGuard,
        CriarSolicitacaoUseCase,
        ConsultarSolicitacaoUseCase,
        {
          provide: VALIDADOR_URL_SEGURA,
          useValue: { validar: jest.fn().mockResolvedValue(undefined) },
        },
        { provide: CREDITOS_CLIENT, useValue: creditosClient },
        { provide: SOLICITACAO_REPOSITORY, useValue: repositorio },
        { provide: FILA_CAPTURA_PUBLISHER, useValue: filaPublisher },
      ],
    }).compile();

    app = modulo.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new FiltroErrosDominio());
    await app.listen(0);
    baseUrl = `${await app.getUrl()}/api`.replace('[::1]', 'localhost');
  });

  afterEach(async () => {
    await app.close();
  });

  const criarToken = () =>
    assinarJwtHs256(
      {
        sub: '22222222-2222-4222-8222-222222222222',
        jti: 'jti-http-test',
        tipo: 'COMUM',
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      segredo,
    );

  const postarSolicitacao = (corpo: Record<string, unknown>) =>
    fetch(`${baseUrl}/solicitacoes`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${criarToken()}`,
      },
      body: JSON.stringify(corpo),
    });

  it('aceita modo VIDEO e retorna 202 publicando modo VIDEO na fila', async () => {
    const resposta = await postarSolicitacao({
      url: 'https://exemplo.com/pagina-video',
      titulo: 'Registro em vídeo',
      modo: 'VIDEO',
    });

    expect(resposta.status).toBe(202);
    const corpo = (await resposta.json()) as { solicitacaoId: string; status: string };
    expect(corpo.status).toBe('PENDENTE');
    expect(filaPublisher.publicarSolicitacao).toHaveBeenCalledWith(
      expect.objectContaining({
        solicitacaoId: corpo.solicitacaoId,
        modo: 'VIDEO',
      }),
    );
  });

  it.each([
    ['AUDIO'],
    ['video'],
    ['tela'],
    [''],
    [null],
    [undefined],
    [123],
  ])('recusa modo inválido (%p) com HTTP 400 DADOS_INVALIDOS', async (modoInvalido) => {
    const payload: Record<string, unknown> = {
      url: 'https://exemplo.com/post',
      titulo: 'Post',
    };
    if (modoInvalido !== undefined) {
      payload.modo = modoInvalido;
    }

    const resposta = await postarSolicitacao(payload);

    expect(resposta.status).toBe(400);
    const corpo = (await resposta.json()) as { erro: { codigo: string; mensagem: string } };
    expect(corpo.erro.codigo).toBe('DADOS_INVALIDOS');
    expect(creditosClient.reservarCredito).not.toHaveBeenCalled();
    expect(repositorio.criar).not.toHaveBeenCalled();
    expect(filaPublisher.publicarSolicitacao).not.toHaveBeenCalled();
  });
});
