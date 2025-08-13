/**
 * @file  client.ts
 * @description Initializes and exports a configured Knex instance for database operations.
 * @author Quest-Global  
 */

import Knex, { Knex as KnexType } from 'knex';
import { CONSTANT, getDBSecret, loggerService } from '../utilities';
import { Secret } from '../modelsManager/secret.model';
import { ENVIRONMENT } from '../configurationManager';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

const KNEX_CONFIG = CONSTANT.KNEX_CONFIG;

const knexInstance = Knex<KnexType.Config>({
  client: ENVIRONMENT.KNEX.ENVIRONMENT_APP_KNEX_RDS_CLIENT || KNEX_CONFIG.KNEX_RDS_CLIENT,
  connection: async (): Promise<KnexType.StaticConnectionConfig> => {
    try {
      logger.info('AWS Secrets call to fetch new secrets');

      let secret: Secret = {};

      if (
        ENVIRONMENT.AWS.ENVIRONMENT_APP_AWS_VAULT_ENABLED === KNEX_CONFIG.AWS_VAULT_ENABLED
      ) {
        logger.info('fetching creds from Vault...');
        secret = await getDBSecret(
          ENVIRONMENT.AWS.ENVIRONMENT_APP_AWS_VAULT_REGION!,
          ENVIRONMENT.KNEX.ENVIRONMENT_APP_KNEX_AWS_VAULT_KEY!
        );
      } else {
        logger.info('fetching creds from env...');
        secret = {
          username: ENVIRONMENT.KNEX.ENVIRONMENT_APP_KNEX_RDS_USER,
          password: ENVIRONMENT.KNEX.ENVIRONMENT_APP_KNEX_RDS_PASSWORD,
          host: ENVIRONMENT.KNEX.ENVIRONMENT_APP_KNEX_RDS_HOST,
          dbname: ENVIRONMENT.KNEX.ENVIRONMENT_APP_KNEX_RDS_DB_NAME,
        };
      }

      const tokenExpiration = Date.now() + CONSTANT.TOKEN_EXPIRATION;

      const ssl =
        ENVIRONMENT.KNEX.ENVIRONMENT_APP_KNEX_RDS_SSL_ENABLED === KNEX_CONFIG.KNEX_RDS_SSL_ENABLED
          ? false
          : { rejectUnauthorized: false };

      return {
        host: ENVIRONMENT.REDIS.ENVIRONMENT_APP_RDS_PROXY_HOST ?? secret.host,
        user: secret.username,
        password: secret.password,
        database: ENVIRONMENT.KNEX.ENVIRONMENT_APP_KNEX_RDS_DB_NAME ?? secret.dbname,
        ssl,
        expirationChecker: () => tokenExpiration <= Date.now(),
      };
    } catch (err) {
      logger.error(err);
      throw new Error('AWS_SECRET_FETCH_FAILED');
    }
  },
  debug: ENVIRONMENT.KNEX.ENVIRONMENT_APP_KNEX_ENABLE_LOGS === 'Y',
  pool: {
    min: parseInt(ENVIRONMENT.REDIS.ENVIRONMENT_APP_RDS_MIN_CONNECTIONS ?? KNEX_CONFIG.RDS_MIN_CONNECTIONS, CONSTANT.STRING_BASE),
    max: parseInt(ENVIRONMENT.REDIS.ENVIRONMENT_APP_RDS_MAX_CONNECTIONS ?? KNEX_CONFIG.RDS_MAX_CONNECTIONS, CONSTANT.STRING_BASE),
    createTimeoutMillis: 15000,
    acquireTimeoutMillis: 15000,
    idleTimeoutMillis: 15000,
    reapIntervalMillis: 1000,
    createRetryIntervalMillis: 100,
  },
  acquireConnectionTimeout: parseInt(
    ENVIRONMENT.REDIS.ENVIRONMENT_APP_RDS_ACQUIRE_CONNECTION_TIMEOUT ?? KNEX_CONFIG.RDS_ACQUIRE_CONNECTION_TIMEOUT,
    CONSTANT.STRING_BASE
  ),
});

export default knexInstance;
