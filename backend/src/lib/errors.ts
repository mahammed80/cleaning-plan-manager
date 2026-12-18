/** Domain error that maps 1:1 onto the API error envelope { statusCode, error, message }. */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly error: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }

  static badRequest(message: string): AppError {
    return new AppError(400, 'Bad Request', message);
  }

  static unauthorized(message = 'Authentication required.'): AppError {
    return new AppError(401, 'Unauthorized', message);
  }

  static forbidden(message = 'You do not have access to this resource.'): AppError {
    return new AppError(403, 'Forbidden', message);
  }

  static notFound(message = 'Resource not found.'): AppError {
    return new AppError(404, 'Not Found', message);
  }

  static conflict(message: string): AppError {
    return new AppError(409, 'Conflict', message);
  }

  static payloadTooLarge(message: string): AppError {
    return new AppError(413, 'Payload Too Large', message);
  }

  static internal(message = 'Something went wrong on our side. Please try again.'): AppError {
    return new AppError(500, 'Internal Server Error', message);
  }
}

export interface ErrorEnvelope {
  statusCode: number;
  error: string;
  message: string;
}

export function toErrorEnvelope(statusCode: number, error: string, message: string): ErrorEnvelope {
  return { statusCode, error, message };
}
