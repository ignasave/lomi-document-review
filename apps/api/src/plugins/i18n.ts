import accepts from '@fastify/accepts';
import type { FastifyInstance } from 'fastify';
import { createInstance } from 'i18next';
import { en, type ApiMessageKey, type ApiTranslate } from '../locales/en.ts';

declare module 'fastify' {
  interface FastifyRequest {
    t: ApiTranslate;
  }
}

type Catalog = { translation: Record<ApiMessageKey, string> };

export async function registerI18n(
  api: FastifyInstance,
  resources: { en: Catalog } & Record<string, Catalog> = {
    en: { translation: en },
  },
) {
  const i18n = createInstance();
  const languages = Object.keys(resources);
  await i18n.init({
    resources,
    lng: 'en',
    fallbackLng: 'en',
    supportedLngs: languages,
  });
  await api.register(accepts);
  api.decorateRequest('t', i18n.getFixedT('en'));
  api.addHook('onRequest', (request, reply, done) => {
    const language = request.language(languages) || 'en';
    request.t = i18n.getFixedT(language);
    reply.header('Content-Language', language);
    reply.header('Vary', 'Accept-Language');
    done();
  });
}
