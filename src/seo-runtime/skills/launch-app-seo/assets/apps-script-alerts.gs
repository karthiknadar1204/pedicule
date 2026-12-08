function alertJson_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

function alertConfig_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('ALERT_SHARED_SECRET') || '';
  var recipient = props.getProperty('ALERT_RECIPIENT') || '';
  var limit = Number(props.getProperty('ALERT_MAX_PER_MINUTE') || '5');
  if (secret.length < 32 || !/^[^\s,@]+@[^\s,@]+\.[^\s,@]+$/.test(recipient) ||
      !Number.isInteger(limit) || limit < 1 || limit > 30) {
    throw new Error('configuration');
  }
  return {secret: secret, recipient: recipient, limit: limit};
}

function authorizeAlertEmail() {
  alertConfig_();
  MailApp.getRemainingDailyQuota();
}

function doPost(e) {
  var config;
  try { config = alertConfig_(); }
  catch (_) { return alertJson_({ok: false, error: 'configuration'}); }
  var body;
  try {
    if (!e || !e.postData || typeof e.postData.contents !== 'string' ||
        e.postData.contents.length > 4096) throw new Error('invalid_payload');
    body = JSON.parse(e.postData.contents);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('invalid_payload');
  } catch (_) { return alertJson_({ok: false, error: 'invalid_payload'}); }
  if (typeof body.secret !== 'string' || body.secret !== config.secret) {
    return alertJson_({ok: false, error: 'unauthorized'});
  }
  var allowed = ['secret', 'app', 'environment', 'category', 'severity', 'timestamp', 'correlationId', 'message'];
  var tokens = ['app', 'environment', 'category', 'correlationId'];
  var invalid = Object.keys(body).some(function (key) { return allowed.indexOf(key) === -1; });
  invalid = invalid || tokens.some(function (key) {
    return typeof body[key] !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(body[key]);
  });
  invalid = invalid || ['info', 'warning', 'critical', 'resolved'].indexOf(body.severity) === -1;
  invalid = invalid || typeof body.timestamp !== 'string' || body.timestamp.length > 40 ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(body.timestamp) || !Number.isFinite(Date.parse(body.timestamp));
  invalid = invalid || (body.message !== undefined &&
    (typeof body.message !== 'string' || body.message.length > 240 || /[\r\n\u0000-\u001f]/.test(body.message)));
  if (invalid) return alertJson_({ok: false, error: 'invalid_payload'});
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return alertJson_({ok: false, error: 'busy'});
  try {
    var cache = CacheService.getScriptCache();
    var eventKey = 'event:' + body.app + ':' + body.environment + ':' + body.category + ':' +
      body.severity + ':' + body.correlationId;
    var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, eventKey);
    var dedupeKey = 'dedupe:' + Utilities.base64EncodeWebSafe(digest);
    if (cache.get(dedupeKey)) return alertJson_({ok: true, status: 'duplicate'});
    var rateKey = 'minute:' + Math.floor(Date.now() / 60000);
    var count = Number(cache.get(rateKey) || '0');
    if (count >= config.limit || MailApp.getRemainingDailyQuota() < 1) {
      return alertJson_({ok: false, error: 'rate_limited'});
    }
    cache.put(rateKey, String(count + 1), 120);
    var fields = ['app', 'environment', 'category', 'severity', 'timestamp', 'correlationId'];
    if (body.message) fields.push('message');
    var text = fields.map(function (key) { return key + ': ' + body[key]; }).join('\n');
    MailApp.sendEmail({to: config.recipient,
      subject: '[' + body.severity + '] ' + body.app + ' / ' + body.category, body: text});
    cache.put(dedupeKey, 'sent', 600);
    return alertJson_({ok: true, status: 'sent'});
  } catch (_) {
    return alertJson_({ok: false, error: 'delivery_failed'});
  } finally { lock.releaseLock(); }
}
