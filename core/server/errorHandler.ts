/** The one mapping from errors to the API's error body (API-6). Handlers throw; they never build an error response. */
import type { FastifyInstance } from 'fastify';
import { auditFailure } from './audit';
import { HttpError } from './http';
import type { FieldError } from './http';
import { ZipRejectedError } from './zip';

/** JSON request bodies are limited to 2 MiB (AUTH-5); multipart uploads have their own limits. */
export const BODY_LIMIT_BYTES = 2 * 1024 * 1024;

/** The field codes the core itself sends. An app has a text for each. */
export type CoreFieldCode = 'required' | 'too_long' | 'too_short' | 'out_of_range' | 'too_many' | 'invalid_format' | 'not_allowed' | 'same_as_setup_password';

/** Builds a field error with the app's English text (API-6). */
export type FieldErrorBuilder = (field: string, code: CoreFieldCode, label: string, params?: Record<string, number>) => FieldError;

interface SchemaIssue {
  keyword?: string;
  instancePath?: string;
  params?: { missingProperty?: string; additionalProperty?: string; limit?: number };
}

/**
 * Field errors with standard codes (API-6) from a request body's schema validation. Field names and limits only,
 * never the submitted values.
 */
function schemaErrorFields(validation: unknown, fieldError: FieldErrorBuilder): FieldError[] {
  if (!Array.isArray(validation)) return [];
  return validation.map((issue: SchemaIssue) => {
    const pathField = (issue.instancePath ?? '').replace(/^\//, '').replaceAll('/', '.');
    const field = [pathField, issue.params?.missingProperty ?? issue.params?.additionalProperty].filter(Boolean).join('.') || '(body)';
    const limit = issue.params?.limit;
    switch (issue.keyword) {
      case 'required': return fieldError(field, 'required', field);
      case 'maxLength': return fieldError(field, 'too_long', field, { max: limit ?? 0 });
      case 'minLength': return limit === 1 ? fieldError(field, 'required', field) : fieldError(field, 'too_short', field, { min: limit ?? 0 });
      case 'maxItems': return fieldError(field, 'too_many', field, { max: limit ?? 0 });
      case 'maximum': return fieldError(field, 'out_of_range', field, { max: limit ?? 0 });
      case 'minimum': return fieldError(field, 'out_of_range', field, { min: limit ?? 0 });
      case 'additionalProperties': case 'enum': case 'const': return fieldError(field, 'not_allowed', field);
      default: return fieldError(field, 'invalid_format', field);
    }
  });
}

export function registerErrorHandler(app: FastifyInstance, fieldError: FieldErrorBuilder): void {
  app.setErrorHandler((error: Error & { statusCode?: number; code?: string; validation?: unknown; validationContext?: string }, request, reply) => {
    if (error instanceof HttpError) {
      auditFailure(request, error.code, error.fields);
      const retryAfter = error.params?.retryAfterSeconds;
      if (typeof retryAfter === 'number') reply.header('Retry-After', String(retryAfter));
      return reply.status(error.statusCode).send({ error: error.code, message: error.message, fields: error.fields, params: error.params });
    }
    if (error instanceof ZipRejectedError) {
      auditFailure(request, 'archive_rejected');
      return reply.status(422).send({ error: 'archive_rejected', message: error.message });
    }
    if (error.validation) {
      // A body that fails its schema is a validation error with field codes (API-6, AUTH-3); bad paths and
      // query strings are malformed requests.
      if (error.validationContext === 'body') {
        const fields = schemaErrorFields(error.validation, fieldError);
        auditFailure(request, 'validation_failed', fields);
        return reply.status(400).send({ error: 'validation_failed', message: fields[0]?.message ?? error.message, fields });
      }
      auditFailure(request, 'invalid_request');
      return reply.status(400).send({ error: 'invalid_request', message: error.message });
    }
    if (error.code === 'FST_REQ_FILE_TOO_LARGE' || error.statusCode === 413) {
      auditFailure(request, 'file_too_large');
      return reply.status(413).send({ error: 'file_too_large', message: 'The upload is too large.', params: { maxBytes: BODY_LIMIT_BYTES } });
    }
    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
      // Fastify's own client errors (malformed JSON, unsupported media type, …) get a standard code.
      const code = error.statusCode === 415 ? 'multipart_required' : 'invalid_request';
      auditFailure(request, code);
      return reply.status(error.statusCode).send({ error: code, message: error.message });
    }
    auditFailure(request, 'internal');
    // Only the error's name, message and stack, and the route: never headers or the body (LOG-9).
    request.log.error({
      source: 'http',
      err: { name: error.name, message: error.message, stack: error.stack },
      method: request.method,
      route: request.routeOptions.url ?? null,
    }, `Unexpected error: ${error.message}`);
    return reply.status(500).send({ error: 'internal', message: 'An unexpected server error occurred.' });
  });
}
