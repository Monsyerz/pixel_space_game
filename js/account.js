(function initializeAccountApi(global) {
  "use strict";

  class AccountError extends Error {
    constructor(message, status = 0, retryAt = null) {
      super(message);
      this.status = status;
      this.retryAt = retryAt;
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
    const retryAfter = response.headers.get("Retry-After")?.trim();
    const retryAt = retryAfter && /^\d+$/.test(retryAfter)
      ? Date.now() + Number(retryAfter) * 1000
      : Date.parse(retryAfter || "");
    const deadline = Number.isFinite(retryAt) ? retryAt : null;
    if (!response.headers.get("content-type")?.includes("application/json")) {
      throw new AccountError("The account server is unavailable.", response.status, deadline);
    }
    let result;
    try {
      result = await response.json();
    } catch {
      throw new AccountError("The account server returned an unreadable response.", response.status, deadline);
    }
    if (!response.ok || !result || typeof result !== "object") {
      throw new AccountError(result?.error || "The account request failed.", response.status, deadline);
    }
    return result;
  }

  global.PSA.accountApi = Object.freeze({ available, request });
})(window);
