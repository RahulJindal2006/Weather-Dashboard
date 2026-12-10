// One kind of error for everything the API can refuse or fail at. Each carries the HTTP status,
// a short code the page can switch on, and a sentence a person can read.
export class HttpError extends Error {
  constructor(status, code, message) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.code = code
  }
}

export const badRequest = (code, message) => new HttpError(400, code, message)
export const notFound = (code, message) => new HttpError(404, code, message)
export const conflict = (code, message) => new HttpError(409, code, message)
export const unavailable = (code, message) => new HttpError(503, code, message)

/** What is sent back for any error: `{ error: { code, message } }`. */
export function errorBody(err) {
  if (err instanceof HttpError) return { status: err.status, body: { error: { code: err.code, message: err.message } } }
  // body-parser's own errors: a body that is not JSON, or one that is too large
  if (err?.type === 'entity.parse.failed') {
    return { status: 400, body: { error: { code: 'invalid_json', message: 'The request body is not valid JSON.' } } }
  }
  if (err?.type === 'entity.too.large') {
    return { status: 413, body: { error: { code: 'too_large', message: 'The request body is too large.' } } }
  }
  return { status: 500, body: { error: { code: 'server_error', message: 'Something went wrong on the server.' } } }
}
