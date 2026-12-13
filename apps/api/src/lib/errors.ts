export class HttpError extends Error {
  constructor(
    public readonly status: number,
    /** Safe, user-facing message. Internal details go to the server log only. */
    public readonly publicMessage: string,
    public readonly code = 'error',
  ) {
    super(publicMessage);
  }
}

export const badRequest = (msg = 'Please check the form and try again.') =>
  new HttpError(400, msg, 'bad_request');
export const unauthorized = () => new HttpError(401, 'Please sign in.', 'unauthorized');
export const forbidden = (msg = 'You don’t have permission to do that.') =>
  new HttpError(403, msg, 'forbidden');
/** Use for records in other companies too — never reveal that they exist. */
export const notFound = () => new HttpError(404, 'Not found.', 'not_found');
export const conflict = (msg = 'This was changed by someone else. Refresh and try again.') =>
  new HttpError(409, msg, 'conflict');
export const tooMany = () =>
  new HttpError(429, 'Too many requests. Please wait a moment.', 'rate_limited');
