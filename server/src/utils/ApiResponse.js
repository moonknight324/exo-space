/**
 * Standardized JSON response envelope:
 * { success: boolean, message: string, data: any, meta?: object }
 */
export class ApiResponse {
  constructor(message, data = null, meta = undefined) {
    this.success = true;
    this.message = message;
    this.data = data;
    if (meta !== undefined) {
      this.meta = meta;
    }
  }
}
