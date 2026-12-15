import { RegistroDatabaseService } from './registro-database.service';

/**
 * registro-api e captura-worker criam o mesmo esquema ao subir. Precisa de PostgreSQL de
 * verdade (TEST_DATABASE_URL; a CI sobe um, e com o banco vazio a corrida é real).
 */
const urlTeste = process.env.TEST_DATABASE_URL;
const descrever = urlTeste ? describe : describe.skip;

descrever('RegistroDatabaseService com vários serviços subindo juntos', () => {
  it('todos criam ou verificam o esquema sem erro', async () => {
    process.env.DATABASE_URL = urlTeste;
    const servicos = Array.from({ length: 8 }, () => new RegistroDatabaseService());
    try {
      const resultados = await Promise.allSettled(servicos.map((s) => s.garantirSchema()));
      expect(resultados.filter((r) => r.status === 'rejected')).toEqual([]);
    } finally {
      await Promise.all(servicos.map((s) => s.onModuleDestroy()));
    }
  });
});
