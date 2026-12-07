import fs from 'fs';
import path from 'path';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';

const SPACES_SCREENSHOT_PREFIX = 'uploads/digitalocean/screenshots/';

let cachedClient: S3Client | null = null;

function assertSpacesConfig(): void {
  if (!env.DO_SPACES_ENDPOINT || !env.DO_SPACES_REGION || !env.DO_SPACES_BUCKET || !env.AWS_ACCESSKEYID || !env.AWS_SECRETACCESSKEY) {
    throw new Error('DigitalOcean Spaces configuration is incomplete.');
  }
}

function normalizeSpacesEndpoint(rawEndpoint: string, bucket: string): string {
  let endpoint = rawEndpoint.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(endpoint)) {
    endpoint = `https://${endpoint}`;
  }
  try {
    const url = new URL(endpoint);
    const bucketPrefix = `${bucket.toLowerCase()}.`;
    if (url.hostname.toLowerCase().startsWith(bucketPrefix)) {
      url.hostname = url.hostname.slice(bucketPrefix.length);
      endpoint = url.toString().replace(/\/+$/, '');
    }
  } catch {
    // Keep sanitized endpoint string if URL parsing fails
  }
  return endpoint;
}

function getSpacesClient(): S3Client {
  assertSpacesConfig();

  if (!cachedClient) {
    cachedClient = new S3Client({
      endpoint: normalizeSpacesEndpoint(env.DO_SPACES_ENDPOINT, env.DO_SPACES_BUCKET),
      region: env.DO_SPACES_REGION,
      forcePathStyle: false,
      credentials: {
        accessKeyId: env.AWS_ACCESSKEYID,
        secretAccessKey: env.AWS_SECRETACCESSKEY,
      },
    });
  }

  return cachedClient;
}

export function isSpacesObjectKey(filePath: string): boolean {
  return typeof filePath === 'string' && filePath.startsWith(SPACES_SCREENSHOT_PREFIX);
}

export function getLocalScreenshotPath(objectKey: string): string {
  return path.resolve(process.cwd(), ...objectKey.split('/'));
}

export async function saveLocalScreenshotCopy(objectKey: string, body: Buffer): Promise<string> {
  const localPath = getLocalScreenshotPath(objectKey);
  await fs.promises.mkdir(path.dirname(localPath), { recursive: true });
  await fs.promises.writeFile(localPath, body);
  return localPath;
}

export async function deleteLocalScreenshotCopy(objectKey: string): Promise<void> {
  const localPath = getLocalScreenshotPath(objectKey);
  try {
    await fs.promises.unlink(localPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return;
    }
    throw err;
  }
}

export function getPublicScreenshotUrl(key: string): string {
  assertSpacesConfig();
  const baseEndpoint = normalizeSpacesEndpoint(env.DO_SPACES_ENDPOINT, env.DO_SPACES_BUCKET);
  const url = new URL(baseEndpoint);
  url.hostname = `${env.DO_SPACES_BUCKET}.${url.hostname}`;
  const normalizedKey = key.replace(/^\/+/, '');
  return `${url.toString().replace(/\/+$/, '')}/${normalizedKey}`;
}

export async function uploadScreenshotToSpaces(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<void> {
  const client = getSpacesClient();

  await client.send(
    new PutObjectCommand({
      Bucket: env.DO_SPACES_BUCKET,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
      ACL: 'public-read',
    })
  );
}

export async function deleteScreenshotFromSpaces(key: string): Promise<void> {
  const client = getSpacesClient();

  await client.send(
    new DeleteObjectCommand({
      Bucket: env.DO_SPACES_BUCKET,
      Key: key,
    })
  );
}

export async function getPresignedScreenshotUrl(
  key: string,
  expiresInSeconds: number = 300
): Promise<string> {
  const client = getSpacesClient();
  const normalizedKey = key.replace(/^\/+/, '');

  const command = new GetObjectCommand({
    Bucket: env.DO_SPACES_BUCKET,
    Key: normalizedKey,
  });

  return getSignedUrl(client, command, { expiresIn: expiresInSeconds });
}
