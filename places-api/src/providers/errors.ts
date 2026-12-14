export class ProviderUnavailableError extends Error {
  constructor() {
    super("The selected places provider is unavailable.");
    this.name = "ProviderUnavailableError";
  }
}

export class ProviderQuotaExceededError extends Error {
  constructor() {
    super("The places provider request limit has been reached.");
    this.name = "ProviderQuotaExceededError";
  }
}
