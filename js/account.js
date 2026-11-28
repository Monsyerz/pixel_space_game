(function initializeAccountApi(global) {
  "use strict";

  class AccountError extends Error {
    constructor(message, status = 0) {
      super(message);
      this.status = status;
    }
  }

  const available = global.document.querySelector('meta[name="psa-account-server"]')?.content === "enabled";

  async function request(path, data) {
    if (!available) {
      throw new AccountError("Accounts are available when the game is served by Flask.");
    }
    let response;
    try {
      response = await global.fetch("/api/" + path, data === undefined ? { signal: AbortSignal.timeout(10000) } : {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-PSA-Request": "1" },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(10000)
      });
    } catch {
      throw new AccountError("The account server did not respond. Try again.");
    }
    if (!response.headers.get("content-type")?.includes("application/json")) {
      throw new AccountError("The account server is unavailable.", response.status);
    }
    const result = await response.json();
    if (!response.ok) throw new AccountError(result.error || "The account request failed.", response.status);
    return result;
  }

  global.PSA.accountApi = Object.freeze({ available, request });
})(window);
