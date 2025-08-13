/**
 * @file  secrets.ts
 * @description Fetches secrets from AWS Secrets Manager.
 * @author Quest-Global
 */

import { SecretsManagerClient, GetSecretValueCommand, GetSecretValueCommandOutput } from '@aws-sdk/client-secrets-manager';
import loggerService from './logger-service';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

export const getDBSecret = async ( awsRegion: string, secretName: string ): Promise<Record<string, string>> => {
  logger.info(`Fetching secrets from AWS for ${awsRegion} and ${secretName}`);

  const client = new SecretsManagerClient({ region: awsRegion });

  const command = new GetSecretValueCommand({ SecretId: secretName });

  const response: GetSecretValueCommandOutput = await client.send(command);

  if (!response.SecretString) {
    throw new Error(`SecretString is undefined for secret ${secretName}`);
  }

  const secrets = JSON.parse(response.SecretString) as Record<string, string>;

  return secrets;
};
