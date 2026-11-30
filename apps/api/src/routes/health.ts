import type { FastifyPluginAsync } from 'fastify';

const healthRoute: FastifyPluginAsync = async (api) => {
  api.get('/health', { schema: { hide: true } }, async () => ({
    status: 'ok',
  }));
};

export default healthRoute;
