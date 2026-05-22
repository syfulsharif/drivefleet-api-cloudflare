export interface MongoDataApiEnv {
  MONGODB_DATA_API_URL: string;
  MONGODB_DATA_API_KEY: string;
  MONGODB_DATA_API_DB: string;
  MONGODB_DATA_API_DATASOURCE: string;
}

const buildUrl = (env: MongoDataApiEnv, action: string) =>
  `${env.MONGODB_DATA_API_URL}/action/${action}`;

const normalizeValue = (value: any): any => {
  if (Array.isArray(value)) {
    return value.map(normalizeValue);
  }

  if (value && typeof value === 'object') {
    if ('$oid' in value && Object.keys(value).length === 1) {
      return value.$oid;
    }

    if ('$date' in value && Object.keys(value).length === 1) {
      const dateValue = value.$date;
      if (typeof dateValue === 'string') {
        return dateValue;
      }
      if (dateValue && typeof dateValue === 'object' && '$numberLong' in dateValue) {
        return new Date(Number(dateValue.$numberLong)).toISOString();
      }
    }

    const normalized: Record<string, any> = {};
    for (const [key, innerValue] of Object.entries(value)) {
      normalized[key] = normalizeValue(innerValue);
    }
    return normalized;
  }

  return value;
};

const requestHeaders = (env: MongoDataApiEnv) => ({
  'Content-Type': 'application/json',
  'api-key': env.MONGODB_DATA_API_KEY,
});

const requestPayload = (env: MongoDataApiEnv, body: object) => ({
  ...body,
  dataSource: env.MONGODB_DATA_API_DATASOURCE,
  database: env.MONGODB_DATA_API_DB,
});

const parseResponse = async (response: Response) => {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Invalid JSON response from MongoDB Data API: ${text}`);
  }
};

const dataApiRequest = async (
  env: MongoDataApiEnv,
  action: string,
  payload: object
) => {
  const response = await fetch(buildUrl(env, action), {
    method: 'POST',
    headers: requestHeaders(env),
    body: JSON.stringify(requestPayload(env, payload)),
  });

  const body = await parseResponse(response);

  if (!response.ok) {
    throw new Error(body?.error || body?.message || `Data API returned status ${response.status}`);
  }

  return body;
};

export const oid = (id: string) => ({ $oid: id });

export const normalizeDocument = <T>(document: any): T => normalizeValue(document) as T;

export const findOne = async <T = any>(
  env: MongoDataApiEnv,
  collection: string,
  filter: object,
  projection?: object
): Promise<T | null> => {
  const body = await dataApiRequest(env, 'findOne', { collection, filter, projection });
  return body.document ? normalizeDocument<T>(body.document) : null;
};

export const findMany = async <T = any>(
  env: MongoDataApiEnv,
  collection: string,
  filter: object = {},
  projection?: object,
  sort?: object
): Promise<T[]> => {
  const payload: any = { collection, filter };
  if (projection) payload.projection = projection;
  if (sort) payload.sort = sort;

  const body = await dataApiRequest(env, 'find', payload);
  return Array.isArray(body.documents)
    ? body.documents.map(normalizeDocument<T>)
    : [];
};

export const insertOne = async (
  env: MongoDataApiEnv,
  collection: string,
  document: object
): Promise<string> => {
  const body = await dataApiRequest(env, 'insertOne', { collection, document });
  const insertedId = body.insertedId;
  if (!insertedId) {
    throw new Error('Failed to insert document.');
  }
  return normalizeValue(insertedId);
};

export const updateOne = async (
  env: MongoDataApiEnv,
  collection: string,
  filter: object,
  update: object,
  upsert = false
) => {
  await dataApiRequest(env, 'updateOne', {
    collection,
    filter,
    update,
    upsert,
  });
};

export const deleteOne = async (
  env: MongoDataApiEnv,
  collection: string,
  filter: object
) => {
  await dataApiRequest(env, 'deleteOne', { collection, filter });
};
