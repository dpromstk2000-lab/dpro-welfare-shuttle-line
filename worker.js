var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker.js
var SERVICE_NAME = "DPRO Welfare Shuttle API";
var WORKER_VERSION = "SHUTTLE-R1C-AUTH-DEADLINE-PRELOCK-20261204";
const CONTRACT_PRELOCK = true;
var DATABASE_VERSION = "SHUTTLE-R2-DB-20260825";
var DEMO_PREPARE_VERSION = "SHUTTLE-7-DEMO-20260728";
var DEMO_STAFF_PIN = "5678";
var DEMO_GUARDIAN_CODE = "DEMO-G01";
var DEMO_GUARDIAN_PIN = "0301";
var PIN_PBKDF2_ITERATIONS = 1e5;
var TOKEN_ISSUER = "dpro-welfare-shuttle";
var TOKEN_AUDIENCE = "dpro-welfare-shuttle-api";
var MAX_JSON_BYTES = 64 * 1024;
var DEFAULT_TOKEN_TTL_SECONDS = 900;
var MIN_TOKEN_TTL_SECONDS = 300;
var MAX_TOKEN_TTL_SECONDS = 1800;
var UPSTREAM_TIMEOUT_MS = 8e3;
var encoder = new TextEncoder();
var decoder = new TextDecoder();
var AppError = class extends Error {
  static {
    __name(this, "AppError");
  }
  constructor(status, code, message, internalMessage = "") {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.internalMessage = internalMessage;
  }
};
var worker_default = {
  async fetch(request, env) {
    const requestId = request.headers.get("cf-ray") || crypto.randomUUID();
    const origin = request.headers.get("origin");
    let corsOrigin = null;
    try {
      corsOrigin = resolveCorsOrigin(origin, env.ALLOWED_ORIGINS);
      if (request.method === "OPTIONS") {
        if (!origin) {
          throw new AppError(
            400,
            "ORIGIN_REQUIRED",
            "\u30D6\u30E9\u30A6\u30B6\u306E\u63A5\u7D9A\u5143\u3092\u78BA\u8A8D\u3067\u304D\u307E\u305B\u3093\u3002"
          );
        }
        if (!corsOrigin) {
          throw new AppError(
            403,
            "ORIGIN_NOT_ALLOWED",
            "\u3053\u306E\u753B\u9762\u304B\u3089API\u3092\u5229\u7528\u3059\u308B\u3053\u3068\u306F\u3067\u304D\u307E\u305B\u3093\u3002"
          );
        }
        return new Response(null, {
          status: 204,
          headers: responseHeaders(corsOrigin, requestId, true)
        });
      }
      if (origin && !corsOrigin) {
        throw new AppError(
          403,
          "ORIGIN_NOT_ALLOWED",
          "\u3053\u306E\u753B\u9762\u304B\u3089API\u3092\u5229\u7528\u3059\u308B\u3053\u3068\u306F\u3067\u304D\u307E\u305B\u3093\u3002"
        );
      }
      const url = new URL(request.url);
      const route = `${request.method.toUpperCase()} ${normalizePath(url.pathname)}`;
      // Contract preparation: public mock demo is separate from this API.
      // Do not unlock without a new reviewed release and isolated real-API QA.
      if (CONTRACT_PRELOCK && route !== "GET /health" && route !== "GET /v1/system/version") {
        throw new AppError(423, "CONTRACT_PRELOCK", "契約前安全ロック中です。公開模擬DEMOをご利用ください。");
      }
      switch (route) {
        case "GET /health":
          return successResponse(
            {
              service: SERVICE_NAME,
              version: WORKER_VERSION,
              status: "healthy",
              contractPrelock: CONTRACT_PRELOCK,
              productionGuard: env.PRODUCTION_GUARD === "enabled",
              environment: ["demo", "production"].includes(env.APP_ENVIRONMENT) ? env.APP_ENVIRONMENT : "unconfigured",
              rateLimitConfigured: typeof env.RATE_LIMITER?.limit === "function" && typeof env.AUTH_RATE_LIMITER?.limit === "function",
              changeDeadlineGuardPrepared: true,
              databaseStatus: "not_checked",
              businessApiEnabled: !CONTRACT_PRELOCK,
              facilitySettingsApiPrepared: true,
              timezone: "Asia/Tokyo",
              checkedAt: (/* @__PURE__ */ new Date()).toISOString()
            },
            200,
            corsOrigin,
            requestId
          );
        case "GET /v1/system/version":
          return successResponse(
            {
              service: SERVICE_NAME,
              workerVersion: WORKER_VERSION,
              requiredDatabaseVersion: DATABASE_VERSION,
              contractPrelock: CONTRACT_PRELOCK,
              businessApiEnabled: !CONTRACT_PRELOCK,
              facilitySettingsApiPrepared: true,
              changeDeadlineGuardPrepared: true,
              apiStage: "SHUTTLE-R1C-AUTH-DEADLINE-PRELOCK"
            },
            200,
            corsOrigin,
            requestId
          );
        case "POST /v1/auth/admin":
          await enforceRateLimit(request, env, "admin-login");
          return await handleAdminLogin(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/auth/staff":
          await enforceRateLimit(request, env, "staff-login");
          return await handleStaffLogin(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/auth/member":
          await enforceRateLimit(request, env, "member-login");
          return await handleMemberLogin(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/auth/member/demo":
          await enforceRateLimit(request, env, "member-demo-login");
          return await handleDemoMemberLogin(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/member/link/request":
          await enforceRateLimit(request, env, "member-link-request");
          return await handleMemberLinkRequest(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "GET /v1/member/home":
          return await handleMemberHome(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/auth/logout":
          return await handleLogout(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/system/check":
          return await handleSystemCheck(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/demo/prepare":
          return await handleDemoPrepare(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "GET /v1/facility/settings":
        case "PATCH /v1/facility/settings":
          return await handleFacilitySettingsR1B(request,env,corsOrigin,requestId);
        case "GET /v1/staff":
          return await handleStaffList(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/staff":
          return await handleStaffCreate(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "GET /v1/vehicles":
          return await handleVehicleList(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/vehicles":
          return await handleVehicleCreate(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "GET /v1/riders":
          return await handleRiderList(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/riders":
          return await handleRiderCreate(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "GET /v1/guardians":
          return await handleGuardianList(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/guardians":
          return await handleGuardianCreate(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/guardian-rider-links":
          return await handleGuardianRiderLinkCreate(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "GET /v1/guardian-rider-links":
          return await handleGuardianRiderLinkList(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "GET /v1/locations":
          return await handleLocationList(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/locations":
          return await handleLocationCreate(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "GET /v1/regular-schedules":
          return await handleRegularScheduleList(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/regular-schedules":
          return await handleRegularScheduleCreate(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "GET /v1/runs":
          return await handleRunList(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/runs/generate":
          return await handleRunGenerate(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "GET /v1/change-requests":
          return await handleChangeRequestList(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "POST /v1/change-requests":
          return await handleChangeRequestCreate(
            request,
            env,
            corsOrigin,
            requestId
          );
        case "GET /v1/dashboard/today":
          return await handleTodayDashboard(
            request,
            env,
            corsOrigin,
            requestId
          );
        default:
          {
            const dynamicResponse = await handleDynamicRoute(
              request,
              env,
              corsOrigin,
              requestId,
              normalizePath(url.pathname)
            );
            if (dynamicResponse) {
              return dynamicResponse;
            }
          }
          return routeNotFoundResponse(
            request.method,
            normalizePath(url.pathname),
            corsOrigin,
            requestId
          );
      }
    } catch (error) {
      const appError = normalizeError(error);
      logError(appError, requestId, request);
      return errorResponse(
        appError.status,
        appError.code,
        appError.message,
        corsOrigin,
        requestId
      );
    }
  }
};

// R1B: existing DB-backed settings. This handler remains behind CONTRACT_PRELOCK.
async function handleFacilitySettingsR1B(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, ["admin"]);
  const staffId = requireStaffActor(session);
  await enforceRateLimit(request, env, "facility-settings", session);
  const method=request.method.toUpperCase();
  if (method!=="GET" && method!=="PATCH") throw new AppError(405,"METHOD_NOT_ALLOWED","操作方法が正しくありません。");
  let patch=null;
  if (method==="PATCH") {
    const body=await readJsonObject(request);
    const strings=["facilityName","phone","address","businessStartTime","businessEndTime","changeDeadlineTime","facilityRevision","settingsRevision"];
    const bools=["sameDayChangeAllowed","notifyPreviousDay","notifyDeparture","notifyBoarding","notifyArrival"];
    const keys=[...strings,...bools];
    if(Object.keys(body).length!==keys.length || keys.some(k=>!Object.hasOwn(body,k)) || strings.some(k=>typeof body[k]!=="string") || bools.some(k=>typeof body[k]!=="boolean")) throw new AppError(400,"INVALID_FACILITY_SETTINGS","設定項目を確認してください。");
    const facilityName=body.facilityName.trim(),phone=body.phone.trim(),address=body.address.trim();
    if(!facilityName || facilityName.length>100 || phone.length>40 || address.length>300 || (phone && !/^0[0-9]{9,10}$/.test(normalizeJapanesePhone(phone)))) throw new AppError(400,"INVALID_FACILITY_DETAILS","事業所名・電話番号・所在地を確認してください。");
    for(const k of ["businessStartTime","businessEndTime","changeDeadlineTime"]) if(!/^([01][0-9]|2[0-3]):[0-5][05]$/.test(body[k])) throw new AppError(400,"INVALID_TIME_STEP","時刻は5分単位で入力してください。");
    if(body.businessStartTime>=body.businessEndTime) throw new AppError(400,"INVALID_BUSINESS_HOURS","運行終了時刻は開始時刻より後にしてください。");
    requireIsoTimestamp(body.facilityRevision,"事業所更新日時"); requireIsoTimestamp(body.settingsRevision,"設定更新日時");
    patch={...body,facilityName,phone,address};
  }
  let result;
  try {
    result=await supabaseRpc(env,"shuttle_facility_settings_r1b",{p_facility_id:session.facilityId,p_staff_id:staffId,p_session_id:session.jti,p_environment:env.APP_ENVIRONMENT,p_patch:patch});
  } catch(e) {
    if(e.internalMessage==="settings changed") throw new AppError(409,"STALE_SETTINGS","設定が他の画面で更新されました。再取得してください。");
    if(e.internalMessage==="existing schedules outside business hours") throw new AppError(400,"SETTINGS_SCHEDULE_CONFLICT","既存の送迎予定が運行時間外になります。設定を確認してください。");
    throw e;
  }
  if(!result || typeof result!=="object" || Array.isArray(result) || result.scheduleStepMinutes!==5 || typeof result.facilityRevision!=="string" || typeof result.settingsRevision!=="string") throw new AppError(502,"FACILITY_SETTINGS_INVALID_RESPONSE","設定の取得結果を確認できませんでした。");
  return successResponse({settings:result, saved:method==="PATCH", lineSent:false},200,corsOrigin,requestId);
}

async function handleAdminLogin(request, env, corsOrigin, requestId) {
  assertBaseConfiguration(env, { requireSession: true });
  const body = await readJsonObject(request);
  const facilityCode = requireFacilityCode(body.facilityCode);
  const managementCode = requireString(
    body.managementCode,
    "\u7BA1\u7406\u30B3\u30FC\u30C9",
    4,
    128
  );
  const facility = await findFacilityByCode(env, facilityCode);
  assertFacilityEnvironment(facility, env);
  const expectedCode = facility.environment === "demo" ? env.DEMO_ADMIN_CODE : env.ADMIN_ACCESS_CODE;
  if (typeof expectedCode !== "string" || expectedCode.length < (facility.environment === "demo" ? 4 : 12) || facility.environment === "production" && expectedCode === "1234") {
    throw new AppError(
      503,
      "ADMIN_AUTH_NOT_CONFIGURED",
      "\u7BA1\u7406\u8005\u8A8D\u8A3C\u306E\u8A2D\u5B9A\u304C\u5B8C\u4E86\u3057\u3066\u3044\u307E\u305B\u3093\u3002\u7BA1\u7406\u8005\u3078\u9023\u7D61\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  const valid = await constantTimeTextEqual(
    managementCode,
    expectedCode
  );
  if (!valid) {
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      "\u4E8B\u696D\u6240\u30B3\u30FC\u30C9\u307E\u305F\u306F\u7BA1\u7406\u30B3\u30FC\u30C9\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002"
    );
  }
  const session = {
    subject: `facility:${facility.id}:admin-code`,
    facilityId: facility.id,
    actorType: "staff",
    actorId: null,
    role: "admin",
    displayName: "\u7BA1\u7406\u8005"
  };
  const token = await issueSessionToken(session, env);
  await writeAuditLog(env, {
    facilityId: facility.id,
    actorType: "staff",
    actorId: null,
    action: "admin_code_login",
    entityType: "session",
    entityId: null,
    requestId,
    request
  });
  return successResponse(
    {
      token,
      expiresIn: getTokenTtlSeconds(env),
      role: "admin",
      facility: publicFacility(facility)
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleAdminLogin, "handleAdminLogin");
async function handleStaffLogin(request, env, corsOrigin, requestId) {
  assertBaseConfiguration(env, { requireSession: true });
  const body = await readJsonObject(request);
  const facilityCode = requireFacilityCode(body.facilityCode);
  const loginId = requireString(body.loginId, "\u30ED\u30B0\u30A4\u30F3ID", 3, 100);
  const pin = requireString(body.pin, "\u6697\u8A3C\u756A\u53F7", 4, 64);
  if (!/^[A-Za-z0-9._@-]{3,100}$/.test(loginId)) {
    throw new AppError(
      400,
      "INVALID_LOGIN_ID",
      "\u30ED\u30B0\u30A4\u30F3ID\u306E\u5F62\u5F0F\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002"
    );
  }
  const facility = await findFacilityByCode(env, facilityCode);
  assertFacilityEnvironment(facility, env);
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,facility_id,staff_code,full_name,staff_role,pin_hash,is_active"
  );
  params.set("facility_id", `eq.${facility.id}`);
  params.set("login_id", `eq.${loginId}`);
  params.set("is_active", "eq.true");
  params.set("limit", "1");
  const staffRows = await supabaseRequest(
    env,
    `shuttle_staff?${params.toString()}`
  );
  const staff = Array.isArray(staffRows) ? staffRows[0] : null;
  const valid = staff && typeof staff.pin_hash === "string" && await verifyPbkdf2Pin(pin, staff.pin_hash, env.SESSION_SECRET);
  if (!valid) {
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      "\u4E8B\u696D\u6240\u30B3\u30FC\u30C9\u3001\u30ED\u30B0\u30A4\u30F3ID\u3001\u6697\u8A3C\u756A\u53F7\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  const session = {
    subject: `staff:${staff.id}`,
    facilityId: facility.id,
    actorType: "staff",
    actorId: staff.id,
    role: staff.staff_role,
    displayName: staff.full_name
  };
  const token = await issueSessionToken(session, env);
  const updateParams = new URLSearchParams();
  updateParams.set("id", `eq.${staff.id}`);
  updateParams.set("facility_id", `eq.${facility.id}`);
  await supabaseRequest(
    env,
    `shuttle_staff?${updateParams.toString()}`,
    {
      method: "PATCH",
      body: { last_login_at: (/* @__PURE__ */ new Date()).toISOString() },
      prefer: "return=minimal"
    }
  );
  await writeAuditLog(env, {
    facilityId: facility.id,
    actorType: "staff",
    actorId: staff.id,
    action: "staff_login",
    entityType: "session",
    entityId: null,
    requestId,
    request
  });
  return successResponse(
    {
      token,
      expiresIn: getTokenTtlSeconds(env),
      role: staff.staff_role,
      staff: {
        id: staff.id,
        staffCode: staff.staff_code,
        fullName: staff.full_name
      },
      facility: publicFacility(facility)
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleStaffLogin, "handleStaffLogin");
async function handleMemberLogin(request, env, corsOrigin, requestId) {
  assertBaseConfiguration(env, { requireSession: true });
  const channelId = requireLineChannelId(env);
  const body = await readJsonObject(request);
  const facilityCode = requireFacilityCode(body.facilityCode);
  const idToken = requireString(
    body.idToken,
    "LINE ID\u30C8\u30FC\u30AF\u30F3",
    20,
    8192
  );
  const nonce = optionalString(body.nonce, "nonce", 8, 200);
  const facility = await findFacilityByCode(env, facilityCode);
  assertFacilityEnvironment(facility, env);
  const lineClaims = await verifyLineIdToken(
    idToken,
    nonce,
    channelId
  );
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,facility_id,guardian_code,full_name,line_user_id,link_status,is_active"
  );
  params.set("facility_id", `eq.${facility.id}`);
  params.set("line_user_id", `eq.${lineClaims.sub}`);
  params.set("link_status", "eq.approved");
  params.set("is_active", "eq.true");
  params.set("limit", "1");
  const guardianRows = await supabaseRequest(
    env,
    `shuttle_guardians?${params.toString()}`
  );
  const guardian = Array.isArray(guardianRows) ? guardianRows[0] : null;
  if (!guardian) {
    throw new AppError(
      403,
      "MEMBER_LINK_NOT_APPROVED",
      "\u3053\u306ELINE\u30A2\u30AB\u30A6\u30F3\u30C8\u306F\u4E8B\u696D\u6240\u3067\u306E\u9023\u643A\u627F\u8A8D\u304C\u5B8C\u4E86\u3057\u3066\u3044\u307E\u305B\u3093\u3002"
    );
  }
  const session = {
    subject: `guardian:${guardian.id}`,
    facilityId: facility.id,
    actorType: "guardian",
    actorId: guardian.id,
    role: "guardian",
    displayName: guardian.full_name
  };
  const token = await issueSessionToken(session, env);
  await writeAuditLog(env, {
    facilityId: facility.id,
    actorType: "guardian",
    actorId: guardian.id,
    action: "guardian_login",
    entityType: "session",
    entityId: null,
    requestId,
    request
  });
  return successResponse(
    {
      token,
      expiresIn: getTokenTtlSeconds(env),
      role: "guardian",
      member: {
        id: guardian.id,
        guardianCode: guardian.guardian_code,
        fullName: guardian.full_name
      },
      facility: publicFacility(facility)
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleMemberLogin, "handleMemberLogin");
function requireLineChannelId(env) {
  if (typeof env.LINE_CHANNEL_ID !== "string" || !/^[0-9]{5,20}$/.test(env.LINE_CHANNEL_ID)) {
    throw new AppError(
      503,
      "LINE_AUTH_NOT_CONFIGURED",
      "LINE\u9023\u643A\u306E\u8A2D\u5B9A\u304C\u5B8C\u4E86\u3057\u3066\u3044\u307E\u305B\u3093\u3002\u7BA1\u7406\u8005\u3078\u9023\u7D61\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  return env.LINE_CHANNEL_ID;
}
__name(requireLineChannelId, "requireLineChannelId");
async function handleDemoMemberLogin(request, env, corsOrigin, requestId) {
  assertBaseConfiguration(env, { requireSession: true });
  const body = await readJsonObject(request);
  const facilityCode = requireFacilityCode(body.facilityCode);
  const guardianCode = requireCode(body.guardianCode, "\u5BB6\u65CF\u756A\u53F7");
  const pin = requireString(body.pin, "\u30C7\u30E2\u6697\u8A3C\u756A\u53F7", 4, 4);
  if (!/^[0-9]{4}$/.test(pin)) {
    throw new AppError(
      400,
      "INVALID_DEMO_MEMBER_PIN",
      "\u30C7\u30E2\u6697\u8A3C\u756A\u53F7\u306F4\u6841\u306E\u534A\u89D2\u6570\u5B57\u3067\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  const facility = await findFacilityByCode(env, facilityCode);
  assertFacilityEnvironment(facility, env);
  if (env.APP_ENVIRONMENT !== "demo" || facility.environment !== "demo" || env.PRODUCTION_GUARD !== "enabled") {
    throw new AppError(
      403,
      "DEMO_MEMBER_LOGIN_FORBIDDEN",
      "\u672C\u756A\u74B0\u5883\u3067\u306F\u30C7\u30E2\u5BB6\u65CF\u30ED\u30B0\u30A4\u30F3\u3092\u5229\u7528\u3067\u304D\u307E\u305B\u3093\u3002"
    );
  }
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,facility_id,guardian_code,full_name,phone_normalized,link_status,is_active"
  );
  params.set("facility_id", `eq.${facility.id}`);
  params.set("guardian_code", `eq.${guardianCode}`);
  params.set("link_status", "eq.approved");
  params.set("is_active", "eq.true");
  params.set("limit", "1");
  const guardianRows = await supabaseRequest(
    env,
    `shuttle_guardians?${params.toString()}`
  );
  const guardian = Array.isArray(guardianRows) ? guardianRows[0] : null;
  const expectedPin = String(guardian?.phone_normalized || "").slice(-4);
  const valid = guardian && guardian.guardian_code === DEMO_GUARDIAN_CODE && expectedPin === DEMO_GUARDIAN_PIN && await constantTimeTextEqual(pin, expectedPin);
  if (!valid) {
    throw new AppError(
      401,
      "INVALID_DEMO_MEMBER_CREDENTIALS",
      "\u5BB6\u65CF\u756A\u53F7\u307E\u305F\u306F\u30C7\u30E2\u6697\u8A3C\u756A\u53F7\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002"
    );
  }
  const token = await issueSessionToken(
    {
      subject: `guardian:${guardian.id}`,
      facilityId: facility.id,
      actorType: "guardian",
      actorId: guardian.id,
      role: "guardian",
      displayName: guardian.full_name
    },
    env
  );
  await writeAuditLog(env, {
    facilityId: facility.id,
    actorType: "guardian",
    actorId: guardian.id,
    action: "guardian_demo_login",
    entityType: "session",
    entityId: null,
    requestId,
    request
  });
  return successResponse(
    {
      token,
      expiresIn: getTokenTtlSeconds(env),
      role: "guardian",
      demo: true,
      member: {
        id: guardian.id,
        guardianCode: guardian.guardian_code,
        fullName: guardian.full_name
      },
      facility: publicFacility(facility)
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleDemoMemberLogin, "handleDemoMemberLogin");
async function handleMemberLinkRequest(request, env, corsOrigin, requestId) {
  assertBaseConfiguration(env, { requireSession: true });
  const channelId = requireLineChannelId(env);
  const body = await readJsonObject(request);
  const facilityCode = requireFacilityCode(body.facilityCode);
  const guardianCode = requireCode(body.guardianCode, "\u5BB6\u65CF\u756A\u53F7");
  const phone = requirePhone(body.phone, "\u767B\u9332\u96FB\u8A71\u756A\u53F7");
  const idToken = requireString(
    body.idToken,
    "LINE ID\u30C8\u30FC\u30AF\u30F3",
    20,
    8192
  );
  const nonce = optionalString(body.nonce, "nonce", 8, 200);
  const facility = await findFacilityByCode(env, facilityCode);
  assertFacilityEnvironment(facility, env);
  const lineClaims = await verifyLineIdToken(
    idToken,
    nonce,
    channelId
  );
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,guardian_code,full_name,phone_normalized,line_user_id,link_status,is_active,updated_at"
  );
  params.set("facility_id", `eq.${facility.id}`);
  params.set("guardian_code", `eq.${guardianCode}`);
  params.set(
    "phone_normalized",
    `eq.${normalizeJapanesePhone(phone)}`
  );
  params.set("is_active", "eq.true");
  params.set("limit", "1");
  const rows = await supabaseRequest(
    env,
    `shuttle_guardians?${params.toString()}`
  );
  const guardian = Array.isArray(rows) ? rows[0] : null;
  if (!guardian) {
    throw new AppError(
      403,
      "MEMBER_IDENTITY_NOT_MATCHED",
      "\u5BB6\u65CF\u756A\u53F7\u3068\u767B\u9332\u96FB\u8A71\u756A\u53F7\u3092\u78BA\u8A8D\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u4E8B\u696D\u6240\u3078\u304A\u554F\u3044\u5408\u308F\u305B\u304F\u3060\u3055\u3044\u3002"
    );
  }
  if (guardian.line_user_id && guardian.line_user_id !== lineClaims.sub) {
    throw new AppError(
      409,
      "MEMBER_ALREADY_LINKED",
      "\u5225\u306ELINE\u30A2\u30AB\u30A6\u30F3\u30C8\u304C\u9023\u643A\u6E08\u307F\u3067\u3059\u3002\u4E8B\u696D\u6240\u3078\u9023\u643A\u89E3\u9664\u3092\u4F9D\u983C\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  if (guardian.line_user_id === lineClaims.sub && guardian.link_status === "approved") {
    return successResponse(
      {
        linkStatus: "approved",
        message: "LINE\u9023\u643A\u306F\u627F\u8A8D\u6E08\u307F\u3067\u3059\u3002\u3082\u3046\u4E00\u5EA6\u30ED\u30B0\u30A4\u30F3\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      },
      200,
      corsOrigin,
      requestId
    );
  }
  const duplicateParams = new URLSearchParams();
  duplicateParams.set("select", "id");
  duplicateParams.set("facility_id", `eq.${facility.id}`);
  duplicateParams.set("line_user_id", `eq.${lineClaims.sub}`);
  duplicateParams.set("id", `neq.${guardian.id}`);
  duplicateParams.set("limit", "1");
  const duplicateRows = await supabaseRequest(
    env,
    `shuttle_guardians?${duplicateParams.toString()}`
  );
  if (Array.isArray(duplicateRows) && duplicateRows[0]) {
    throw new AppError(
      409,
      "LINE_ACCOUNT_ALREADY_USED",
      "\u3053\u306ELINE\u30A2\u30AB\u30A6\u30F3\u30C8\u306F\u5225\u306E\u5BB6\u65CF\u60C5\u5831\u3068\u9023\u643A\u6E08\u307F\u3067\u3059\u3002\u4E8B\u696D\u6240\u3078\u304A\u554F\u3044\u5408\u308F\u305B\u304F\u3060\u3055\u3044\u3002"
    );
  }
  const updateParams = new URLSearchParams();
  updateParams.set("id", `eq.${guardian.id}`);
  updateParams.set("facility_id", `eq.${facility.id}`);
  updateParams.set("updated_at", `eq.${guardian.updated_at}`);
  const updatedRows = await supabaseRequest(
    env,
    `shuttle_guardians?${updateParams.toString()}`,
    {
      method: "PATCH",
      body: {
        line_user_id: lineClaims.sub,
        link_status: "pending"
      },
      prefer: "return=representation"
    }
  );
  const updated = Array.isArray(updatedRows) ? updatedRows[0] : null;
  if (!updated) {
    throw staleUpdateError();
  }
  await writeAuditLog(env, {
    facilityId: facility.id,
    actorType: "guardian",
    actorId: guardian.id,
    action: "request_line_link",
    entityType: "guardian",
    entityId: guardian.id,
    requestId,
    request
  });
  return successResponse(
    {
      linkStatus: "pending",
      message: "LINE\u9023\u643A\u3092\u7533\u8ACB\u3057\u307E\u3057\u305F\u3002\u4E8B\u696D\u6240\u306E\u627F\u8A8D\u5F8C\u306B\u5229\u7528\u3067\u304D\u307E\u3059\u3002"
    },
    202,
    corsOrigin,
    requestId
  );
}
__name(handleMemberLinkRequest, "handleMemberLinkRequest");
async function handleMemberHome(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, ["guardian"]);
  await enforceRateLimit(request, env, "member-home", session);
  const url = new URL(request.url);
  const serviceDate = requireDate(
    url.searchParams.get("serviceDate") || jstDateString(/* @__PURE__ */ new Date()),
    "\u9001\u8FCE\u65E5"
  );
  const facility = await findFacilityById(env, session.facilityId);
  assertFacilityEnvironment(facility, env);
  const guardianParams = new URLSearchParams();
  guardianParams.set(
    "select",
    "id,guardian_code,full_name,relationship,link_status,is_active"
  );
  guardianParams.set("id", `eq.${session.actorId}`);
  guardianParams.set("facility_id", `eq.${session.facilityId}`);
  guardianParams.set("link_status", "eq.approved");
  guardianParams.set("is_active", "eq.true");
  guardianParams.set("limit", "1");
  const guardianRows = await supabaseRequest(
    env,
    `shuttle_guardians?${guardianParams.toString()}`
  );
  const guardian = Array.isArray(guardianRows) ? guardianRows[0] : null;
  if (!guardian) {
    throw new AppError(
      403,
      "MEMBER_LINK_NOT_APPROVED",
      "LINE\u9023\u643A\u306E\u627F\u8A8D\u72B6\u614B\u3092\u78BA\u8A8D\u3067\u304D\u307E\u305B\u3093\u3002\u4E8B\u696D\u6240\u3078\u304A\u554F\u3044\u5408\u308F\u305B\u304F\u3060\u3055\u3044\u3002"
    );
  }
  const linkParams = new URLSearchParams();
  linkParams.set(
    "select",
    "id,rider_id,is_primary,can_view_schedule,can_request_change,approved_at"
  );
  linkParams.set("facility_id", `eq.${session.facilityId}`);
  linkParams.set("guardian_id", `eq.${session.actorId}`);
  linkParams.set("approved_at", "not.is.null");
  const linkRows = await supabaseRequest(
    env,
    `shuttle_guardian_rider_links?${linkParams.toString()}`
  );
  const links = Array.isArray(linkRows) ? linkRows : [];
  const riderIds = [...new Set(links.map((row) => row.rider_id))];
  if (riderIds.length === 0) {
    return successResponse(
      {
        member: publicMemberGuardian(guardian),
        facility: publicFacility(facility),
        serviceDate,
        riders: [],
        schedules: [],
        stops: [],
        changeRequests: []
      },
      200,
      corsOrigin,
      requestId
    );
  }
  const riders = await fetchRowsByIds(
    env,
    "shuttle_riders",
    session.facilityId,
    riderIds,
    "id,rider_code,full_name,is_active"
  );
  const allowedRiderIds = riders.filter((row) => row.is_active).map((row) => row.id);
  const viewableRiderIds = links.filter(
    (row) => row.can_view_schedule && allowedRiderIds.includes(row.rider_id)
  ).map((row) => row.rider_id);
  const riderById = new Map(riders.map((row) => [row.id, row]));
  const linkByRiderId = new Map(
    links.map((row) => [row.rider_id, row])
  );
  let schedules = [];
  if (viewableRiderIds.length > 0) {
    const dayOfWeek = (/* @__PURE__ */ new Date(
      `${serviceDate}T12:00:00+09:00`
    )).getUTCDay();
    const scheduleParams = new URLSearchParams();
    scheduleParams.set(
      "select",
      "id,rider_id,service_type,pickup_location_id,dropoff_location_id,scheduled_pickup_time,scheduled_dropoff_time,effective_from,effective_to,is_active"
    );
    scheduleParams.set("facility_id", `eq.${session.facilityId}`);
    scheduleParams.set(
      "rider_id",
      `in.(${viewableRiderIds.join(",")})`
    );
    scheduleParams.set("day_of_week", `eq.${dayOfWeek}`);
    scheduleParams.set("effective_from", `lte.${serviceDate}`);
    scheduleParams.set(
      "or",
      `(effective_to.is.null,effective_to.gte.${serviceDate})`
    );
    scheduleParams.set("is_active", "eq.true");
    scheduleParams.set("order", "scheduled_pickup_time.asc");
    const scheduleRows = await supabaseRequest(
      env,
      `shuttle_regular_schedules?${scheduleParams.toString()}`
    );
    schedules = Array.isArray(scheduleRows) ? scheduleRows : [];
  }
  const locationIds = [
    ...new Set(
      schedules.flatMap((row) => [
        row.pickup_location_id,
        row.dropoff_location_id
      ])
    )
  ].filter(Boolean);
  const locations = await fetchRowsByIds(
    env,
    "shuttle_locations",
    session.facilityId,
    locationIds,
    "id,location_type,location_name"
  );
  const locationById = new Map(
    locations.map((row) => [row.id, row])
  );
  let stops = [];
  if (viewableRiderIds.length > 0) {
    const rangeStart = /* @__PURE__ */ new Date(
      `${serviceDate}T00:00:00+09:00`
    );
    const rangeEnd = new Date(rangeStart.getTime() + 864e5);
    const stopParams = new URLSearchParams();
    stopParams.set(
      "select",
      "id,run_id,rider_id,pickup_location_id,dropoff_location_id,planned_pickup_at,planned_dropoff_at,actual_boarded_at,actual_arrived_at,actual_handed_over_at,actual_completed_at,stop_status"
    );
    stopParams.set("facility_id", `eq.${session.facilityId}`);
    stopParams.set(
      "rider_id",
      `in.(${viewableRiderIds.join(",")})`
    );
    stopParams.set(
      "planned_pickup_at",
      `gte.${rangeStart.toISOString()}`
    );
    stopParams.append(
      "planned_pickup_at",
      `lt.${rangeEnd.toISOString()}`
    );
    stopParams.set("order", "planned_pickup_at.asc");
    const stopRows = await supabaseRequest(
      env,
      `shuttle_stops?${stopParams.toString()}`
    );
    stops = Array.isArray(stopRows) ? stopRows : [];
  }
  const runIds = [...new Set(stops.map((row) => row.run_id))];
  const runs = await fetchRowsByIds(
    env,
    "shuttle_runs",
    session.facilityId,
    runIds,
    "id,run_code,service_type,scheduled_start_at,scheduled_end_at,actual_start_at,actual_end_at,run_status"
  );
  const runById = new Map(runs.map((row) => [row.id, row]));
  const changeParams = new URLSearchParams();
  changeParams.set(
    "select",
    "id,rider_id,service_date,request_type,requested_changes,request_status,reviewed_at,review_notes,created_at,updated_at"
  );
  changeParams.set("facility_id", `eq.${session.facilityId}`);
  changeParams.set("guardian_id", `eq.${session.actorId}`);
  changeParams.set("service_date", `eq.${serviceDate}`);
  changeParams.set("order", "created_at.desc");
  const changeRows = await supabaseRequest(
    env,
    `shuttle_change_requests?${changeParams.toString()}`
  );
  return successResponse(
    {
      member: publicMemberGuardian(guardian),
      facility: publicFacility(facility),
      serviceDate,
      riders: allowedRiderIds.map(
        (riderId) => publicMemberRider(
          riderById.get(riderId),
          linkByRiderId.get(riderId)
        )
      ),
      schedules: schedules.map(
        (row) => publicMemberSchedule(
          row,
          riderById.get(row.rider_id),
          locationById
        )
      ),
      stops: stops.map(
        (row) => publicMemberStop(
          row,
          riderById.get(row.rider_id),
          runById.get(row.run_id),
          locationById
        )
      ),
      changeRequests: (changeRows || []).map(
        publicMemberChangeRequest
      )
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleMemberHome, "handleMemberHome");
async function handleLogout(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "driver",
    "attendant",
    "reception",
    "guardian"
  ]);
  if (session.actorType === "staff" && isUuid(session.actorId)) {
    await revokeStaffSession(
      env,
      session.facilityId,
      session.actorId,
      session.jti,
      "logout"
    );
  }
  await writeAuditLog(env, {
    facilityId: session.facilityId,
    actorType: session.actorType,
    actorId: session.actorId,
    action: "logout",
    entityType: "session",
    entityId: session.jti,
    requestId,
    request,
    newData: {
      serverRevoked: session.actorType === "staff" && isUuid(session.actorId),
      reason: "logout"
    }
  });
  return successResponse(
    {
      loggedOut: true,
      message: "\u30ED\u30B0\u30A2\u30A6\u30C8\u3057\u307E\u3057\u305F\u3002\u7AEF\u672B\u306E\u8A8D\u8A3C\u60C5\u5831\u3092\u524A\u9664\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleLogout, "handleLogout");
async function handleSystemCheck(request, env, corsOrigin, requestId) {
  assertBaseConfiguration(env, { requireSession: true });
  await readJsonObject(request, { allowEmpty: true });
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher"
  ]);
  await enforceRateLimit(request, env, "system-check", session);
  const facility = await findFacilityById(env, session.facilityId);
  assertFacilityEnvironment(facility, env);
  const settingsParams = new URLSearchParams();
  settingsParams.set(
    "select",
    "schedule_step_minutes,business_start_time,business_end_time,change_deadline_time,same_day_change_allowed,allow_demo_prepare"
  );
  settingsParams.set("facility_id", `eq.${facility.id}`);
  settingsParams.set("limit", "1");
  const [
    databaseCheck,
    settingsRows,
    phoneA,
    phoneB,
    phoneC,
    phoneD,
    demoStatus,
    demoMemberStatus
  ] = await Promise.all([
    supabaseRpc(env, "shuttle_schema_check", {}),
    supabaseRequest(
      env,
      `shuttle_settings?${settingsParams.toString()}`
    ),
    supabaseRpc(env, "shuttle_normalize_phone", {
      p_phone: "090-1234-5678"
    }),
    supabaseRpc(env, "shuttle_normalize_phone", {
      p_phone: "\uFF10\uFF19\uFF10 \uFF11\uFF12\uFF13\uFF14 \uFF15\uFF16\uFF17\uFF18"
    }),
    supabaseRpc(env, "shuttle_normalize_phone", {
      p_phone: "+81 90 1234 5678"
    }),
    supabaseRpc(env, "shuttle_normalize_phone", {
      p_phone: "0081 90 1234 5678"
    }),
    facility.environment === "demo" ? supabaseRpc(env, "shuttle_demo_status", {
      p_facility_id: facility.id
    }) : Promise.resolve(null),
    facility.environment === "demo" ? getDemoMemberStatus(env, facility.id) : Promise.resolve(null)
  ]);
  const settings = Array.isArray(settingsRows) ? settingsRows[0] : null;
  const phoneNormalizationOk = phoneA === "09012345678" && phoneB === phoneA && phoneC === phoneA && phoneD === phoneA;
  const workerPhoneValues = [
    normalizeJapanesePhone("090-1234-5678"),
    normalizeJapanesePhone("090 1234 5678"),
    normalizeJapanesePhone("\uFF10\uFF19\uFF10 \uFF11\uFF12\uFF13\uFF14 \uFF15\uFF16\uFF17\uFF18"),
    normalizeJapanesePhone("+81 90 1234 5678"),
    normalizeJapanesePhone("0081 90 1234 5678")
  ];
  const workerPhoneNormalizationOk = workerPhoneValues.every(
    (value) => value === "09012345678"
  );
  const databaseOk = databaseCheck && databaseCheck.ok === true && databaseCheck.version === DATABASE_VERSION;
  const facilitySettingsOk = settings && settings.schedule_step_minutes === 5;
  const productionGuardOk = env.PRODUCTION_GUARD === "enabled" && facility.environment === env.APP_ENVIRONMENT && (facility.environment !== "production" || typeof env.ADMIN_ACCESS_CODE === "string" && env.ADMIN_ACCESS_CODE.length >= 12 && env.ADMIN_ACCESS_CODE !== "1234");
  const corsConfigured = parseAllowedOrigins(env.ALLOWED_ORIGINS).length > 0;
  const lineConfigured = typeof env.LINE_CHANNEL_ID === "string" && /^[0-9]{5,20}$/.test(env.LINE_CHANNEL_ID);
  const rateLimitConfigured = Boolean(env.RATE_LIMITER);
  const demoDataOk = facility.environment !== "demo" || demoStatus && demoStatus.ok === true && demoStatus.prepared === true;
  const demoMemberOk = facility.environment !== "demo" || demoMemberStatus?.ready === true;
  const memberAuthenticationOk = facility.environment === "demo" ? demoMemberOk : lineConfigured;
  const requiredOk = databaseOk && facilitySettingsOk && phoneNormalizationOk && workerPhoneNormalizationOk && productionGuardOk && demoDataOk && memberAuthenticationOk;
  return successResponse(
    {
      systemCheck: {
        ok: requiredOk,
        stage: "SHUTTLE-R2",
        checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
        worker: {
          status: "pass",
          version: WORKER_VERSION
        },
        database: {
          status: databaseOk ? "pass" : "fail",
          version: databaseCheck?.version || null,
          requiredVersion: DATABASE_VERSION,
          missingTables: databaseCheck?.missing_tables || [],
          missingRpcs: databaseCheck?.missing_rpcs || [],
          rlsDisabledTables: databaseCheck?.rls_disabled_tables || [],
          constraintCount: databaseCheck?.constraint_count ?? null,
          indexCount: databaseCheck?.index_count ?? null
        },
        facility: {
          status: facilitySettingsOk ? "pass" : "fail",
          facilityCode: facility.facility_code,
          environment: facility.environment,
          scheduleStepMinutes: settings?.schedule_step_minutes ?? null,
          businessStartTime: settings?.business_start_time ?? null,
          businessEndTime: settings?.business_end_time ?? null
        },
        phoneNormalization: {
          status: phoneNormalizationOk && workerPhoneNormalizationOk ? "pass" : "fail",
          normalizedValue: phoneNormalizationOk ? phoneA : null,
          workerNormalizedValue: workerPhoneNormalizationOk ? workerPhoneValues[4] : null,
          zeroZero81Checked: true
        },
        productionGuard: {
          status: productionGuardOk ? "pass" : "fail"
        },
        demoData: {
          status: facility.environment !== "demo" ? "not_applicable" : demoDataOk ? "pass" : "pending",
          version: DEMO_PREPARE_VERSION,
          prepared: facility.environment === "demo" ? demoStatus?.prepared === true : null,
          duplicateSafe: facility.environment === "demo" ? demoStatus?.duplicate_safe === true : null,
          staffCount: demoStatus?.staff_count ?? null,
          vehicleCount: demoStatus?.vehicle_count ?? null,
          riderCount: demoStatus?.rider_count ?? null,
          locationCount: demoStatus?.location_count ?? null,
          scheduleCount: demoStatus?.schedule_count ?? null,
          dispatcherLoginReady: demoStatus?.dispatcher_login_ready ?? null,
          memberLoginReady: facility.environment === "demo" ? demoMemberOk : null,
          guardianCount: demoMemberStatus?.guardianCount ?? null,
          guardianLinkCount: demoMemberStatus?.linkCount ?? null
        },
        browserCors: {
          status: corsConfigured ? "pass" : "pending",
          requiredBeforeFrontendPublication: true
        },
        lineMemberAuthentication: {
          status: lineConfigured ? "pass" : "pending",
          configured: lineConfigured,
          requiredAtStep: facility.environment === "production" ? "\u672C\u756A\u5C0E\u5165\u524D" : "LIFF\u5B9F\u6A5F\u78BA\u8A8D\u6642",
          demoPortalReady: facility.environment === "demo" ? demoMemberOk : null
        },
        rateLimiting: {
          status: rateLimitConfigured ? "pass" : "recommended",
          bindingName: "RATE_LIMITER"
        },
        operationalApi: {
          status: "pass",
          riderManagement: true,
          guardianManagement: true,
          memberPortal: true,
          secureLineLinkRequest: true,
          regularSchedules: true,
          dailyRuns: true,
          staffAssignments: true,
          rideEvents: true,
          changeRequests: true,
          optimisticLocking: true,
          idempotencyKeys: true,
          demoPrepare: true,
          staffSessionRevocation: true
        }
      }
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleSystemCheck, "handleSystemCheck");
async function handleDemoPrepare(request, env, corsOrigin, requestId) {
  assertBaseConfiguration(env, { requireSession: true });
  const body = await readJsonObject(request, { allowEmpty: true });
  const session = await requireSession(request, env, ["admin"]);
  await enforceRateLimit(request, env, "demo-prepare", session);
  const facility = await findFacilityById(env, session.facilityId);
  assertFacilityEnvironment(facility, env);
  if (env.PRODUCTION_GUARD !== "enabled" || env.APP_ENVIRONMENT !== "demo" || facility.environment !== "demo") {
    throw new AppError(
      403,
      "DEMO_PREPARE_FORBIDDEN",
      "\u672C\u756A\u4E8B\u696D\u6240\u3067\u306F\u30C7\u30E2\u30C7\u30FC\u30BF\u3092\u6E96\u5099\u3067\u304D\u307E\u305B\u3093\u3002"
    );
  }
  return await runIdempotentOperation(
    request,
    env,
    session,
    "demo-prepare",
    body,
    corsOrigin,
    requestId,
    async () => {
      const pinHash = await hashPbkdf2Pin(DEMO_STAFF_PIN, env.SESSION_SECRET);
      const demoData = await supabaseRpc(
        env,
        "shuttle_demo_prepare",
        {
          p_facility_id: facility.id,
          p_staff_pin_hash: pinHash
        }
      );
      if (!demoData || demoData.ok !== true || demoData.prepared !== true) {
        throw new AppError(
          502,
          "DEMO_PREPARE_INCOMPLETE",
          "\u30C7\u30E2\u30C7\u30FC\u30BF\u306E\u6E96\u5099\u7D50\u679C\u3092\u78BA\u8A8D\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u518D\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002"
        );
      }
      const demoMember = await ensureDemoMember(
        env,
        facility.id
      );
      await writeAuditLog(env, {
        facilityId: facility.id,
        actorType: session.actorType,
        actorId: session.actorId,
        action: "demo_prepare_api",
        entityType: "facility",
        entityId: facility.id,
        requestId,
        request,
        newData: {
          version: DEMO_PREPARE_VERSION,
          duplicateSafe: true
        }
      });
      return {
        status: 200,
        payload: {
          demoData: {
            version: demoData.version || DEMO_PREPARE_VERSION,
            prepared: true,
            duplicateSafe: demoData.duplicate_safe === true,
            counts: demoData.counts || {}
          },
          demoStaff: {
            loginId: "demo.dispatcher",
            pin: DEMO_STAFF_PIN,
            role: "dispatcher"
          },
          demoMember: {
            guardianCode: demoMember.guardian.guardian_code,
            pin: DEMO_GUARDIAN_PIN,
            fullName: demoMember.guardian.full_name,
            riderName: demoMember.rider.full_name
          }
        }
      };
    }
  );
}
__name(handleDemoPrepare, "handleDemoPrepare");
async function ensureDemoMember(env, facilityId) {
  const riderParams = new URLSearchParams();
  riderParams.set("select", "id,rider_code,full_name");
  riderParams.set("facility_id", `eq.${facilityId}`);
  riderParams.set("rider_code", "eq.DEMO-R01");
  riderParams.set("is_active", "eq.true");
  riderParams.set("limit", "1");
  const riderRows = await supabaseRequest(
    env,
    `shuttle_riders?${riderParams.toString()}`
  );
  const rider = Array.isArray(riderRows) ? riderRows[0] : null;
  if (!rider) {
    throw new AppError(
      502,
      "DEMO_MEMBER_RIDER_MISSING",
      "\u30C7\u30E2\u5BB6\u65CF\u306B\u7D10\u3065\u3051\u308B\u5229\u7528\u8005\u3092\u78BA\u8A8D\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002"
    );
  }
  const guardianParams = new URLSearchParams();
  guardianParams.set(
    "select",
    "id,guardian_code,full_name,phone,phone_normalized,line_user_id,link_status,is_active"
  );
  guardianParams.set("facility_id", `eq.${facilityId}`);
  guardianParams.set("guardian_code", `eq.${DEMO_GUARDIAN_CODE}`);
  guardianParams.set("limit", "1");
  const guardianRows = await supabaseRequest(
    env,
    `shuttle_guardians?${guardianParams.toString()}`
  );
  let guardian = Array.isArray(guardianRows) ? guardianRows[0] : null;
  if (!guardian) {
    const inserted = await supabaseRequest(
      env,
      "shuttle_guardians",
      {
        method: "POST",
        body: {
          facility_id: facilityId,
          guardian_code: DEMO_GUARDIAN_CODE,
          full_name: "\u30C7\u30E2 \u5BB6\u65CFA",
          relationship: "\u5BB6\u65CF",
          phone: "090-0000-0301",
          link_status: "approved",
          notification_preferences: {},
          is_active: true
        },
        prefer: "return=representation"
      }
    );
    guardian = Array.isArray(inserted) ? inserted[0] : null;
  } else {
    const patchParams = new URLSearchParams();
    patchParams.set("id", `eq.${guardian.id}`);
    patchParams.set("facility_id", `eq.${facilityId}`);
    const updated = await supabaseRequest(
      env,
      `shuttle_guardians?${patchParams.toString()}`,
      {
        method: "PATCH",
        body: {
          full_name: "\u30C7\u30E2 \u5BB6\u65CFA",
          relationship: "\u5BB6\u65CF",
          phone: "090-0000-0301",
          link_status: "approved",
          is_active: true
        },
        prefer: "return=representation"
      }
    );
    guardian = Array.isArray(updated) ? updated[0] : guardian;
  }
  if (!guardian) {
    throw new AppError(
      502,
      "DEMO_MEMBER_GUARDIAN_MISSING",
      "\u30C7\u30E2\u5BB6\u65CF\u60C5\u5831\u3092\u6E96\u5099\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002"
    );
  }
  const linkParams = new URLSearchParams();
  linkParams.set("select", "id,approved_at");
  linkParams.set("facility_id", `eq.${facilityId}`);
  linkParams.set("guardian_id", `eq.${guardian.id}`);
  linkParams.set("rider_id", `eq.${rider.id}`);
  linkParams.set("limit", "1");
  const linkRows = await supabaseRequest(
    env,
    `shuttle_guardian_rider_links?${linkParams.toString()}`
  );
  let link = Array.isArray(linkRows) ? linkRows[0] : null;
  if (!link) {
    const inserted = await supabaseRequest(
      env,
      "shuttle_guardian_rider_links",
      {
        method: "POST",
        body: {
          facility_id: facilityId,
          guardian_id: guardian.id,
          rider_id: rider.id,
          is_primary: true,
          can_view_schedule: true,
          can_request_change: true,
          approved_at: (/* @__PURE__ */ new Date()).toISOString(),
          approved_by_staff_id: null
        },
        prefer: "return=representation"
      }
    );
    link = Array.isArray(inserted) ? inserted[0] : null;
  } else {
    const patchParams = new URLSearchParams();
    patchParams.set("id", `eq.${link.id}`);
    patchParams.set("facility_id", `eq.${facilityId}`);
    const updated = await supabaseRequest(
      env,
      `shuttle_guardian_rider_links?${patchParams.toString()}`,
      {
        method: "PATCH",
        body: {
          is_primary: true,
          can_view_schedule: true,
          can_request_change: true,
          approved_at: link.approved_at || (/* @__PURE__ */ new Date()).toISOString()
        },
        prefer: "return=representation"
      }
    );
    link = Array.isArray(updated) ? updated[0] : link;
  }
  if (!link) {
    throw new AppError(
      502,
      "DEMO_MEMBER_LINK_MISSING",
      "\u30C7\u30E2\u5BB6\u65CF\u3068\u5229\u7528\u8005\u3092\u7D10\u3065\u3051\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002"
    );
  }
  return { guardian, rider, link };
}
__name(ensureDemoMember, "ensureDemoMember");
async function getDemoMemberStatus(env, facilityId) {
  const guardianParams = new URLSearchParams();
  guardianParams.set("select", "id");
  guardianParams.set("facility_id", `eq.${facilityId}`);
  guardianParams.set("guardian_code", `eq.${DEMO_GUARDIAN_CODE}`);
  guardianParams.set("link_status", "eq.approved");
  guardianParams.set("is_active", "eq.true");
  const guardianRows = await supabaseRequest(
    env,
    `shuttle_guardians?${guardianParams.toString()}`
  );
  const guardian = Array.isArray(guardianRows) ? guardianRows[0] : null;
  if (!guardian) {
    return { ready: false, guardianCount: 0, linkCount: 0 };
  }
  const linkParams = new URLSearchParams();
  linkParams.set("select", "id");
  linkParams.set("facility_id", `eq.${facilityId}`);
  linkParams.set("guardian_id", `eq.${guardian.id}`);
  linkParams.set("approved_at", "not.is.null");
  const linkRows = await supabaseRequest(
    env,
    `shuttle_guardian_rider_links?${linkParams.toString()}`
  );
  const linkCount = Array.isArray(linkRows) ? linkRows.length : 0;
  return {
    ready: linkCount > 0,
    guardianCount: 1,
    linkCount
  };
}
__name(getDemoMemberStatus, "getDemoMemberStatus");
async function handleDynamicRoute(request, env, corsOrigin, requestId, path) {
  const method = request.method.toUpperCase();
  const uuidPattern = "([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})";
  const routes = [
    {
      method: "PATCH",
      pattern: new RegExp(`^/v1/staff/${uuidPattern}$`, "i"),
      handler: handleStaffUpdate
    },
    {
      method: "PATCH",
      pattern: new RegExp(`^/v1/vehicles/${uuidPattern}$`, "i"),
      handler: handleVehicleUpdate
    },
    {
      method: "GET",
      pattern: new RegExp(`^/v1/riders/${uuidPattern}$`, "i"),
      handler: handleRiderDetail
    },
    {
      method: "PATCH",
      pattern: new RegExp(`^/v1/riders/${uuidPattern}$`, "i"),
      handler: handleRiderUpdate
    },
    {
      method: "PATCH",
      pattern: new RegExp(`^/v1/guardians/${uuidPattern}$`, "i"),
      handler: handleGuardianUpdate
    },
    {
      method: "PATCH",
      pattern: new RegExp(`^/v1/locations/${uuidPattern}$`, "i"),
      handler: handleLocationUpdate
    },
    {
      method: "PATCH",
      pattern: new RegExp(
        `^/v1/regular-schedules/${uuidPattern}$`,
        "i"
      ),
      handler: handleRegularScheduleUpdate
    },
    {
      method: "GET",
      pattern: new RegExp(`^/v1/runs/${uuidPattern}$`, "i"),
      handler: handleRunDetail
    },
    {
      method: "PATCH",
      pattern: new RegExp(`^/v1/runs/${uuidPattern}$`, "i"),
      handler: handleRunUpdate
    },
    {
      method: "POST",
      pattern: new RegExp(
        `^/v1/runs/${uuidPattern}/staff$`,
        "i"
      ),
      handler: handleRunStaffAssign
    },
    {
      method: "POST",
      pattern: new RegExp(
        `^/v1/runs/${uuidPattern}/staff/remove$`,
        "i"
      ),
      handler: handleRunStaffRemove
    },
    {
      method: "POST",
      pattern: new RegExp(
        `^/v1/stops/${uuidPattern}/events$`,
        "i"
      ),
      handler: handleRideEvent
    },
    {
      method: "POST",
      pattern: new RegExp(
        `^/v1/stops/${uuidPattern}/correct$`,
        "i"
      ),
      handler: handleStopStatusCorrection
    },
    {
      method: "POST",
      pattern: new RegExp(
        `^/v1/change-requests/${uuidPattern}/review$`,
        "i"
      ),
      handler: handleChangeRequestReview
    }
  ];
  for (const route of routes) {
    const match = path.match(route.pattern);
    if (match && route.method === method) {
      return await route.handler(
        request,
        env,
        corsOrigin,
        requestId,
        match[1]
      );
    }
  }
  return null;
}
__name(handleDynamicRoute, "handleDynamicRoute");
async function handleStaffList(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher"
  ]);
  await enforceRateLimit(request, env, "staff-list", session);
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,staff_code,full_name,staff_role,phone,login_id,is_active,last_login_at,updated_at"
  );
  params.set("facility_id", `eq.${session.facilityId}`);
  params.set("order", "staff_role.asc,full_name.asc");
  params.set("limit", String(getQueryLimit(request, 100, 200)));
  const rows = await supabaseRequest(
    env,
    `shuttle_staff?${params.toString()}`
  );
  return successResponse(
    {
      staff: (rows || []).map(publicStaff),
      count: Array.isArray(rows) ? rows.length : 0
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleStaffList, "handleStaffList");
async function handleStaffCreate(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, ["admin"]);
  await enforceRateLimit(request, env, "staff-create", session);
  const body = await readJsonObject(request);
  const staffCode = requireCode(body.staffCode, "\u30B9\u30BF\u30C3\u30D5\u30B3\u30FC\u30C9");
  const fullName = requireString(body.fullName, "\u6C0F\u540D", 1, 100);
  const staffRole = requireEnum(
    body.staffRole,
    "\u6A29\u9650",
    ["admin", "dispatcher", "driver", "attendant", "reception"]
  );
  const phone = optionalPhone(body.phone, "\u96FB\u8A71\u756A\u53F7");
  const loginId = optionalLoginId(body.loginId);
  const pin = optionalPin(body.pin);
  if (loginId && !pin || !loginId && pin) {
    throw new AppError(
      400,
      "LOGIN_PAIR_REQUIRED",
      "\u30ED\u30B0\u30A4\u30F3ID\u3068\u6697\u8A3C\u756A\u53F7\u306F\u4E21\u65B9\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  const isActive = optionalBoolean(body.isActive, true, "\u6709\u52B9\u72B6\u614B");
  return await runIdempotentOperation(
    request,
    env,
    session,
    "staff-create",
    body,
    corsOrigin,
    requestId,
    async () => {
      const rows = await supabaseRequest(env, "shuttle_staff", {
        method: "POST",
        body: {
          facility_id: session.facilityId,
          staff_code: staffCode,
          full_name: fullName,
          staff_role: staffRole,
          phone,
          login_id: loginId,
          pin_hash: pin ? await hashPbkdf2Pin(pin, env.SESSION_SECRET) : null,
          is_active: isActive
        },
        prefer: "return=representation"
      });
      const staff = Array.isArray(rows) ? rows[0] : null;
      await writeAuditLog(env, {
        facilityId: session.facilityId,
        actorType: session.actorType,
        actorId: session.actorId,
        action: "create_staff",
        entityType: "staff",
        entityId: staff?.id || null,
        requestId,
        request
      });
      return {
        status: 201,
        payload: { staff: publicStaff(staff) }
      };
    }
  );
}
__name(handleStaffCreate, "handleStaffCreate");
async function handleStaffUpdate(request, env, corsOrigin, requestId, staffId) {
  const session = await requireSession(request, env, ["admin"]);
  await enforceRateLimit(request, env, "staff-update", session);
  const body = await readJsonObject(request);
  const expectedUpdatedAt = requireIsoTimestamp(
    body.expectedUpdatedAt,
    "\u66F4\u65B0\u524D\u65E5\u6642"
  );
  const changes = {};
  if (body.fullName !== void 0) {
    changes.full_name = requireString(body.fullName, "\u6C0F\u540D", 1, 100);
  }
  if (body.staffRole !== void 0) {
    changes.staff_role = requireEnum(
      body.staffRole,
      "\u6A29\u9650",
      ["admin", "dispatcher", "driver", "attendant", "reception"]
    );
  }
  if (body.phone !== void 0) {
    changes.phone = optionalPhone(body.phone, "\u96FB\u8A71\u756A\u53F7");
  }
  if (body.loginId !== void 0) {
    changes.login_id = optionalLoginId(body.loginId);
  }
  if (body.pin !== void 0) {
    const pin = optionalPin(body.pin);
    changes.pin_hash = pin ? await hashPbkdf2Pin(pin, env.SESSION_SECRET) : null;
  }
  if (body.isActive !== void 0) {
    changes.is_active = requireBoolean(body.isActive, "\u6709\u52B9\u72B6\u614B");
  }
  assertHasChanges(changes);
  const params = new URLSearchParams();
  params.set("id", `eq.${staffId}`);
  params.set("facility_id", `eq.${session.facilityId}`);
  params.set("updated_at", `eq.${expectedUpdatedAt}`);
  const rows = await supabaseRequest(
    env,
    `shuttle_staff?${params.toString()}`,
    {
      method: "PATCH",
      body: changes,
      prefer: "return=representation"
    }
  );
  const staff = Array.isArray(rows) ? rows[0] : null;
  if (!staff) {
    throw staleUpdateError();
  }
  const authorityChanged = [
    "staff_role",
    "is_active",
    "login_id",
    "pin_hash"
  ].some((key) => Object.prototype.hasOwnProperty.call(changes, key));
  if (authorityChanged) {
    await revokeStaffSessionsForAuthorityChange(
      env,
      session.facilityId,
      staffId
    );
    await writeAuditLog(env, {
      facilityId: session.facilityId,
      actorType: session.actorType,
      actorId: session.actorId,
      action: "staff_authority_changed",
      entityType: "staff",
      entityId: staffId,
      requestId,
      request,
      newData: {
        staffRole: staff.staff_role,
        isActive: staff.is_active,
        activeSessionsRevoked: true
      }
    });
  }
  await writeAuditLog(env, {
    facilityId: session.facilityId,
    actorType: session.actorType,
    actorId: session.actorId,
    action: "update_staff",
    entityType: "staff",
    entityId: staffId,
    requestId,
    request
  });
  return successResponse(
    { staff: publicStaff(staff) },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleStaffUpdate, "handleStaffUpdate");
async function handleVehicleList(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "driver",
    "attendant",
    "reception"
  ]);
  await enforceRateLimit(request, env, "vehicle-list", session);
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,vehicle_code,vehicle_name,plate_number,passenger_capacity,wheelchair_capacity,has_lift,vehicle_status,is_active,updated_at"
  );
  params.set("facility_id", `eq.${session.facilityId}`);
  params.set("order", "vehicle_name.asc");
  params.set("limit", "200");
  const rows = await supabaseRequest(
    env,
    `shuttle_vehicles?${params.toString()}`
  );
  return successResponse(
    {
      vehicles: (rows || []).map(publicVehicle),
      count: Array.isArray(rows) ? rows.length : 0
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleVehicleList, "handleVehicleList");
async function handleVehicleCreate(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, ["admin"]);
  await enforceRateLimit(request, env, "vehicle-create", session);
  const body = await readJsonObject(request);
  const vehicleCode = requireCode(body.vehicleCode, "\u8ECA\u4E21\u30B3\u30FC\u30C9");
  const vehicleName = requireString(body.vehicleName, "\u8ECA\u4E21\u540D", 1, 100);
  return await runIdempotentOperation(
    request,
    env,
    session,
    "vehicle-create",
    body,
    corsOrigin,
    requestId,
    async () => {
      const rows = await supabaseRequest(env, "shuttle_vehicles", {
        method: "POST",
        body: {
          facility_id: session.facilityId,
          vehicle_code: vehicleCode,
          vehicle_name: vehicleName,
          plate_number: optionalString(
            body.plateNumber,
            "\u30CA\u30F3\u30D0\u30FC",
            1,
            50
          ),
          passenger_capacity: requireInteger(
            body.passengerCapacity ?? 4,
            "\u901A\u5E38\u5EA7\u5E2D\u6570",
            0,
            100
          ),
          wheelchair_capacity: requireInteger(
            body.wheelchairCapacity ?? 0,
            "\u8ECA\u3044\u3059\u5B9A\u54E1",
            0,
            20
          ),
          has_lift: optionalBoolean(
            body.hasLift,
            false,
            "\u30EA\u30D5\u30C8\u88C5\u5099"
          ),
          vehicle_status: optionalEnum(
            body.vehicleStatus,
            "\u8ECA\u4E21\u72B6\u614B",
            ["available", "maintenance", "unavailable"],
            "available"
          ),
          is_active: optionalBoolean(body.isActive, true, "\u6709\u52B9\u72B6\u614B")
        },
        prefer: "return=representation"
      });
      const vehicle = Array.isArray(rows) ? rows[0] : null;
      await writeAuditLog(env, {
        facilityId: session.facilityId,
        actorType: session.actorType,
        actorId: session.actorId,
        action: "create_vehicle",
        entityType: "vehicle",
        entityId: vehicle?.id || null,
        requestId,
        request
      });
      return {
        status: 201,
        payload: { vehicle: publicVehicle(vehicle) }
      };
    }
  );
}
__name(handleVehicleCreate, "handleVehicleCreate");
async function handleVehicleUpdate(request, env, corsOrigin, requestId, vehicleId) {
  const session = await requireSession(request, env, ["admin"]);
  await enforceRateLimit(request, env, "vehicle-update", session);
  const body = await readJsonObject(request);
  const expectedUpdatedAt = requireIsoTimestamp(
    body.expectedUpdatedAt,
    "\u66F4\u65B0\u524D\u65E5\u6642"
  );
  const changes = {};
  if (body.vehicleName !== void 0) {
    changes.vehicle_name = requireString(
      body.vehicleName,
      "\u8ECA\u4E21\u540D",
      1,
      100
    );
  }
  if (body.plateNumber !== void 0) {
    changes.plate_number = optionalString(
      body.plateNumber,
      "\u30CA\u30F3\u30D0\u30FC",
      1,
      50
    );
  }
  if (body.passengerCapacity !== void 0) {
    changes.passenger_capacity = requireInteger(
      body.passengerCapacity,
      "\u901A\u5E38\u5EA7\u5E2D\u6570",
      0,
      100
    );
  }
  if (body.wheelchairCapacity !== void 0) {
    changes.wheelchair_capacity = requireInteger(
      body.wheelchairCapacity,
      "\u8ECA\u3044\u3059\u5B9A\u54E1",
      0,
      20
    );
  }
  if (body.hasLift !== void 0) {
    changes.has_lift = requireBoolean(body.hasLift, "\u30EA\u30D5\u30C8\u88C5\u5099");
  }
  if (body.vehicleStatus !== void 0) {
    changes.vehicle_status = requireEnum(
      body.vehicleStatus,
      "\u8ECA\u4E21\u72B6\u614B",
      ["available", "maintenance", "unavailable"]
    );
  }
  if (body.isActive !== void 0) {
    changes.is_active = requireBoolean(body.isActive, "\u6709\u52B9\u72B6\u614B");
  }
  assertHasChanges(changes);
  const params = new URLSearchParams();
  params.set("id", `eq.${vehicleId}`);
  params.set("facility_id", `eq.${session.facilityId}`);
  params.set("updated_at", `eq.${expectedUpdatedAt}`);
  const rows = await supabaseRequest(
    env,
    `shuttle_vehicles?${params.toString()}`,
    {
      method: "PATCH",
      body: changes,
      prefer: "return=representation"
    }
  );
  const vehicle = Array.isArray(rows) ? rows[0] : null;
  if (!vehicle) {
    throw staleUpdateError();
  }
  await writeAuditLog(env, {
    facilityId: session.facilityId,
    actorType: session.actorType,
    actorId: session.actorId,
    action: "update_vehicle",
    entityType: "vehicle",
    entityId: vehicleId,
    requestId,
    request
  });
  return successResponse(
    { vehicle: publicVehicle(vehicle) },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleVehicleUpdate, "handleVehicleUpdate");
async function handleRiderList(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "reception"
  ]);
  await enforceRateLimit(request, env, "rider-list", session);
  const url = new URL(request.url);
  const query = optionalSearchQuery(url.searchParams.get("query"));
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,rider_code,full_name,full_name_kana,phone,phone_normalized,transport_support_level,uses_wheelchair,requires_handover,transport_notes,emergency_contact_name,emergency_contact_phone,is_active,created_at,updated_at"
  );
  params.set("facility_id", `eq.${session.facilityId}`);
  params.set("order", "full_name.asc");
  params.set("limit", String(getQueryLimit(request, 50, 200)));
  if (query) {
    const phone = normalizeJapanesePhone(query);
    if (phone) {
      params.set("phone_normalized", `eq.${phone}`);
    } else {
      const safe = escapePostgrestSearch(query);
      params.set(
        "or",
        `(full_name.ilike.*${safe}*,full_name_kana.ilike.*${safe}*,rider_code.ilike.*${safe}*)`
      );
    }
  }
  const rows = await supabaseRequest(
    env,
    `shuttle_riders?${params.toString()}`
  );
  return successResponse(
    {
      riders: (rows || []).map(publicRider),
      count: Array.isArray(rows) ? rows.length : 0
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleRiderList, "handleRiderList");
async function handleRiderDetail(request, env, corsOrigin, requestId, riderId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "driver",
    "attendant",
    "reception"
  ]);
  await enforceRateLimit(request, env, "rider-detail", session);
  const rider = await findRiderById(env, session.facilityId, riderId);
  const locationParams = new URLSearchParams();
  locationParams.set(
    "select",
    "id,location_type,location_name,postal_code,address_line1,address_line2,access_notes,is_default_pickup,is_default_dropoff,is_active,updated_at"
  );
  locationParams.set("facility_id", `eq.${session.facilityId}`);
  locationParams.set("rider_id", `eq.${riderId}`);
  locationParams.set("is_active", "eq.true");
  locationParams.set("order", "location_name.asc");
  const linkParams = new URLSearchParams();
  linkParams.set(
    "select",
    "id,guardian_id,is_primary,can_view_schedule,can_request_change,approved_at"
  );
  linkParams.set("facility_id", `eq.${session.facilityId}`);
  linkParams.set("rider_id", `eq.${riderId}`);
  const [locations, links] = await Promise.all([
    supabaseRequest(
      env,
      `shuttle_locations?${locationParams.toString()}`
    ),
    supabaseRequest(
      env,
      `shuttle_guardian_rider_links?${linkParams.toString()}`
    )
  ]);
  let guardians = [];
  if (Array.isArray(links) && links.length > 0) {
    const guardianIds = links.map((link) => link.guardian_id);
    const guardianParams = new URLSearchParams();
    guardianParams.set(
      "select",
      "id,guardian_code,full_name,relationship,phone,link_status,is_active,updated_at"
    );
    guardianParams.set("facility_id", `eq.${session.facilityId}`);
    guardianParams.set("id", `in.(${guardianIds.join(",")})`);
    const guardianRows = await supabaseRequest(
      env,
      `shuttle_guardians?${guardianParams.toString()}`
    );
    const linkByGuardian = new Map(
      links.map((link) => [link.guardian_id, link])
    );
    guardians = (guardianRows || []).map((row) => ({
      ...publicGuardian(row),
      link: publicGuardianLink(linkByGuardian.get(row.id))
    }));
  }
  return successResponse(
    {
      rider: publicRider(rider),
      locations: (locations || []).map(publicLocation),
      guardians
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleRiderDetail, "handleRiderDetail");
async function handleRiderCreate(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "reception"
  ]);
  await enforceRateLimit(request, env, "rider-create", session);
  const body = await readJsonObject(request);
  const riderCode = requireCode(body.riderCode, "\u5229\u7528\u8005\u756A\u53F7");
  const fullName = requireString(body.fullName, "\u5229\u7528\u8005\u6C0F\u540D", 1, 100);
  const fullNameKana = optionalString(
    body.fullNameKana,
    "\u3075\u308A\u304C\u306A",
    1,
    100
  );
  const phone = optionalPhone(body.phone, "\u96FB\u8A71\u756A\u53F7");
  const transportSupportLevel = optionalEnum(
    body.transportSupportLevel,
    "\u79FB\u52D5\u652F\u63F4\u533A\u5206",
    [
      "independent",
      "supervision",
      "partial_assist",
      "full_assist",
      "wheelchair"
    ],
    "independent"
  );
  const usesWheelchair = optionalBoolean(
    body.usesWheelchair,
    transportSupportLevel === "wheelchair",
    "\u8ECA\u3044\u3059\u5229\u7528"
  );
  const requiresHandover = optionalBoolean(
    body.requiresHandover,
    false,
    "\u5F15\u6E21\u3057\u78BA\u8A8D"
  );
  const transportNotes = optionalString(
    body.transportNotes,
    "\u9001\u8FCE\u4E0A\u306E\u6CE8\u610F",
    1,
    1e3
  );
  const emergencyContactName = optionalString(
    body.emergencyContactName,
    "\u7DCA\u6025\u9023\u7D61\u5148\u6C0F\u540D",
    1,
    100
  );
  const emergencyContactPhone = optionalPhone(
    body.emergencyContactPhone,
    "\u7DCA\u6025\u9023\u7D61\u5148\u96FB\u8A71\u756A\u53F7"
  );
  return await runIdempotentOperation(
    request,
    env,
    session,
    "rider-create",
    body,
    corsOrigin,
    requestId,
    async () => {
      await assertRiderNotDuplicated(
        env,
        session.facilityId,
        fullName,
        phone
      );
      const rows = await supabaseRequest(env, "shuttle_riders", {
        method: "POST",
        body: {
          facility_id: session.facilityId,
          rider_code: riderCode,
          full_name: fullName,
          full_name_kana: fullNameKana,
          phone,
          transport_support_level: transportSupportLevel,
          uses_wheelchair: usesWheelchair,
          requires_handover: requiresHandover,
          transport_notes: transportNotes,
          emergency_contact_name: emergencyContactName,
          emergency_contact_phone: emergencyContactPhone,
          is_active: optionalBoolean(body.isActive, true, "\u6709\u52B9\u72B6\u614B")
        },
        prefer: "return=representation"
      });
      const rider = Array.isArray(rows) ? rows[0] : null;
      await writeAuditLog(env, {
        facilityId: session.facilityId,
        actorType: session.actorType,
        actorId: session.actorId,
        action: "create_rider",
        entityType: "rider",
        entityId: rider?.id || null,
        requestId,
        request
      });
      return {
        status: 201,
        payload: { rider: publicRider(rider) }
      };
    }
  );
}
__name(handleRiderCreate, "handleRiderCreate");
async function handleRiderUpdate(request, env, corsOrigin, requestId, riderId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "reception"
  ]);
  await enforceRateLimit(request, env, "rider-update", session);
  const body = await readJsonObject(request);
  const expectedUpdatedAt = requireIsoTimestamp(
    body.expectedUpdatedAt,
    "\u66F4\u65B0\u524D\u65E5\u6642"
  );
  const changes = {};
  if (body.fullName !== void 0) {
    changes.full_name = requireString(
      body.fullName,
      "\u5229\u7528\u8005\u6C0F\u540D",
      1,
      100
    );
  }
  if (body.fullNameKana !== void 0) {
    changes.full_name_kana = optionalString(
      body.fullNameKana,
      "\u3075\u308A\u304C\u306A",
      1,
      100
    );
  }
  if (body.phone !== void 0) {
    changes.phone = optionalPhone(body.phone, "\u96FB\u8A71\u756A\u53F7");
  }
  if (body.transportSupportLevel !== void 0) {
    changes.transport_support_level = requireEnum(
      body.transportSupportLevel,
      "\u79FB\u52D5\u652F\u63F4\u533A\u5206",
      [
        "independent",
        "supervision",
        "partial_assist",
        "full_assist",
        "wheelchair"
      ]
    );
  }
  if (body.usesWheelchair !== void 0) {
    changes.uses_wheelchair = requireBoolean(
      body.usesWheelchair,
      "\u8ECA\u3044\u3059\u5229\u7528"
    );
  }
  if (body.requiresHandover !== void 0) {
    changes.requires_handover = requireBoolean(
      body.requiresHandover,
      "\u5F15\u6E21\u3057\u78BA\u8A8D"
    );
  }
  if (body.transportNotes !== void 0) {
    changes.transport_notes = optionalString(
      body.transportNotes,
      "\u9001\u8FCE\u4E0A\u306E\u6CE8\u610F",
      1,
      1e3
    );
  }
  if (body.emergencyContactName !== void 0) {
    changes.emergency_contact_name = optionalString(
      body.emergencyContactName,
      "\u7DCA\u6025\u9023\u7D61\u5148\u6C0F\u540D",
      1,
      100
    );
  }
  if (body.emergencyContactPhone !== void 0) {
    changes.emergency_contact_phone = optionalPhone(
      body.emergencyContactPhone,
      "\u7DCA\u6025\u9023\u7D61\u5148\u96FB\u8A71\u756A\u53F7"
    );
  }
  if (body.isActive !== void 0) {
    changes.is_active = requireBoolean(body.isActive, "\u6709\u52B9\u72B6\u614B");
  }
  assertHasChanges(changes);
  const params = new URLSearchParams();
  params.set("id", `eq.${riderId}`);
  params.set("facility_id", `eq.${session.facilityId}`);
  params.set("updated_at", `eq.${expectedUpdatedAt}`);
  const rows = await supabaseRequest(
    env,
    `shuttle_riders?${params.toString()}`,
    {
      method: "PATCH",
      body: changes,
      prefer: "return=representation"
    }
  );
  const rider = Array.isArray(rows) ? rows[0] : null;
  if (!rider) {
    throw staleUpdateError();
  }
  await writeAuditLog(env, {
    facilityId: session.facilityId,
    actorType: session.actorType,
    actorId: session.actorId,
    action: "update_rider",
    entityType: "rider",
    entityId: riderId,
    requestId,
    request
  });
  return successResponse(
    { rider: publicRider(rider) },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleRiderUpdate, "handleRiderUpdate");
async function handleGuardianList(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "reception"
  ]);
  await enforceRateLimit(request, env, "guardian-list", session);
  const url = new URL(request.url);
  const query = optionalSearchQuery(url.searchParams.get("query"));
  const riderId = optionalUuid(
    url.searchParams.get("riderId"),
    "\u5229\u7528\u8005ID"
  );
  let guardianIds = null;
  if (riderId) {
    const linkParams = new URLSearchParams();
    linkParams.set("select", "guardian_id");
    linkParams.set("facility_id", `eq.${session.facilityId}`);
    linkParams.set("rider_id", `eq.${riderId}`);
    const links = await supabaseRequest(
      env,
      `shuttle_guardian_rider_links?${linkParams.toString()}`
    );
    guardianIds = (links || []).map((link) => link.guardian_id);
    if (guardianIds.length === 0) {
      return successResponse(
        { guardians: [], count: 0 },
        200,
        corsOrigin,
        requestId
      );
    }
  }
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,guardian_code,full_name,relationship,phone,phone_normalized,line_user_id,link_status,notification_preferences,is_active,created_at,updated_at"
  );
  params.set("facility_id", `eq.${session.facilityId}`);
  params.set("order", "full_name.asc");
  params.set("limit", String(getQueryLimit(request, 50, 200)));
  if (guardianIds) {
    params.set("id", `in.(${guardianIds.join(",")})`);
  }
  if (query) {
    const phone = normalizeJapanesePhone(query);
    if (phone) {
      params.set("phone_normalized", `eq.${phone}`);
    } else {
      const safe = escapePostgrestSearch(query);
      params.set(
        "or",
        `(full_name.ilike.*${safe}*,guardian_code.ilike.*${safe}*)`
      );
    }
  }
  const rows = await supabaseRequest(
    env,
    `shuttle_guardians?${params.toString()}`
  );
  return successResponse(
    {
      guardians: (rows || []).map(publicGuardian),
      count: Array.isArray(rows) ? rows.length : 0
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleGuardianList, "handleGuardianList");
async function handleGuardianCreate(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "reception"
  ]);
  await enforceRateLimit(request, env, "guardian-create", session);
  const body = await readJsonObject(request);
  const guardianCode = requireCode(body.guardianCode, "\u5BB6\u65CF\u756A\u53F7");
  const fullName = requireString(body.fullName, "\u5BB6\u65CF\u6C0F\u540D", 1, 100);
  const phone = requirePhone(body.phone, "\u96FB\u8A71\u756A\u53F7");
  const relationship = optionalString(
    body.relationship,
    "\u7D9A\u67C4",
    1,
    50
  );
  return await runIdempotentOperation(
    request,
    env,
    session,
    "guardian-create",
    body,
    corsOrigin,
    requestId,
    async () => {
      await assertGuardianNotDuplicated(
        env,
        session.facilityId,
        fullName,
        phone
      );
      const rows = await supabaseRequest(env, "shuttle_guardians", {
        method: "POST",
        body: {
          facility_id: session.facilityId,
          guardian_code: guardianCode,
          full_name: fullName,
          relationship,
          phone,
          link_status: optionalEnum(
            body.linkStatus,
            "LINE\u9023\u643A\u72B6\u614B",
            ["pending", "approved", "rejected", "suspended"],
            "pending"
          ),
          notification_preferences: requireOptionalPlainObject(
            body.notificationPreferences,
            "\u901A\u77E5\u8A2D\u5B9A"
          ),
          is_active: optionalBoolean(body.isActive, true, "\u6709\u52B9\u72B6\u614B")
        },
        prefer: "return=representation"
      });
      const guardian = Array.isArray(rows) ? rows[0] : null;
      await writeAuditLog(env, {
        facilityId: session.facilityId,
        actorType: session.actorType,
        actorId: session.actorId,
        action: "create_guardian",
        entityType: "guardian",
        entityId: guardian?.id || null,
        requestId,
        request
      });
      return {
        status: 201,
        payload: { guardian: publicGuardian(guardian) }
      };
    }
  );
}
__name(handleGuardianCreate, "handleGuardianCreate");
async function handleGuardianUpdate(request, env, corsOrigin, requestId, guardianId) {
  const session = await requireSession(request, env, [
    "admin",
    "reception"
  ]);
  await enforceRateLimit(request, env, "guardian-update", session);
  const body = await readJsonObject(request);
  const expectedUpdatedAt = requireIsoTimestamp(
    body.expectedUpdatedAt,
    "\u66F4\u65B0\u524D\u65E5\u6642"
  );
  const changes = {};
  if (body.fullName !== void 0) {
    changes.full_name = requireString(body.fullName, "\u5BB6\u65CF\u6C0F\u540D", 1, 100);
  }
  if (body.relationship !== void 0) {
    changes.relationship = optionalString(
      body.relationship,
      "\u7D9A\u67C4",
      1,
      50
    );
  }
  if (body.phone !== void 0) {
    changes.phone = requirePhone(body.phone, "\u96FB\u8A71\u756A\u53F7");
  }
  if (body.linkStatus !== void 0) {
    changes.link_status = requireEnum(
      body.linkStatus,
      "LINE\u9023\u643A\u72B6\u614B",
      ["pending", "approved", "rejected", "suspended"]
    );
  }
  if (body.notificationPreferences !== void 0) {
    changes.notification_preferences = requirePlainObject(
      body.notificationPreferences,
      "\u901A\u77E5\u8A2D\u5B9A"
    );
  }
  if (body.isActive !== void 0) {
    changes.is_active = requireBoolean(body.isActive, "\u6709\u52B9\u72B6\u614B");
  }
  if (body.clearLineLink === true) {
    if (session.role !== "admin") {
      throw new AppError(
        403,
        "ADMIN_REQUIRED_FOR_LINE_UNLINK",
        "LINE\u9023\u643A\u306E\u89E3\u9664\u306B\u306F\u7BA1\u7406\u8005\u30ED\u30B0\u30A4\u30F3\u304C\u5FC5\u8981\u3067\u3059\u3002"
      );
    }
    changes.line_user_id = null;
    changes.link_status = "pending";
  } else if (body.clearLineLink !== void 0 && body.clearLineLink !== false) {
    throw new AppError(
      400,
      "INVALID_BOOLEAN",
      "LINE\u9023\u643A\u89E3\u9664\u306E\u6307\u5B9A\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002"
    );
  }
  assertHasChanges(changes);
  const params = new URLSearchParams();
  params.set("id", `eq.${guardianId}`);
  params.set("facility_id", `eq.${session.facilityId}`);
  params.set("updated_at", `eq.${expectedUpdatedAt}`);
  if (body.linkStatus === "approved") {
    params.set("line_user_id", "not.is.null");
  }
  const rows = await supabaseRequest(
    env,
    `shuttle_guardians?${params.toString()}`,
    {
      method: "PATCH",
      body: changes,
      prefer: "return=representation"
    }
  );
  const guardian = Array.isArray(rows) ? rows[0] : null;
  if (!guardian) {
    throw staleUpdateError();
  }
  await writeAuditLog(env, {
    facilityId: session.facilityId,
    actorType: session.actorType,
    actorId: session.actorId,
    action: "update_guardian",
    entityType: "guardian",
    entityId: guardianId,
    requestId,
    request
  });
  return successResponse(
    { guardian: publicGuardian(guardian) },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleGuardianUpdate, "handleGuardianUpdate");
async function handleGuardianRiderLinkList(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "reception"
  ]);
  await enforceRateLimit(request, env, "guardian-link-list", session);
  const url = new URL(request.url);
  const guardianId = optionalUuid(
    url.searchParams.get("guardianId"),
    "\u5BB6\u65CFID"
  );
  const riderId = optionalUuid(
    url.searchParams.get("riderId"),
    "\u5229\u7528\u8005ID"
  );
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,guardian_id,rider_id,is_primary,can_view_schedule,can_request_change,approved_at,created_at"
  );
  params.set("facility_id", `eq.${session.facilityId}`);
  if (guardianId) {
    params.set("guardian_id", `eq.${guardianId}`);
  }
  if (riderId) {
    params.set("rider_id", `eq.${riderId}`);
  }
  params.set("order", "created_at.asc");
  params.set("limit", String(getQueryLimit(request, 200, 500)));
  const rows = await supabaseRequest(
    env,
    `shuttle_guardian_rider_links?${params.toString()}`
  );
  return successResponse(
    {
      links: (rows || []).map(publicGuardianLink),
      count: Array.isArray(rows) ? rows.length : 0
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleGuardianRiderLinkList, "handleGuardianRiderLinkList");
async function handleGuardianRiderLinkCreate(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "reception"
  ]);
  await enforceRateLimit(request, env, "guardian-link-create", session);
  const body = await readJsonObject(request);
  const guardianId = requireUuid(body.guardianId, "\u5BB6\u65CFID");
  const riderId = requireUuid(body.riderId, "\u5229\u7528\u8005ID");
  const [guardianRows] = await Promise.all([
    fetchRowsByIds(
      env,
      "shuttle_guardians",
      session.facilityId,
      [guardianId],
      "id"
    ),
    findRiderById(env, session.facilityId, riderId)
  ]);
  if (!guardianRows[0]) {
    throw new AppError(
      404,
      "GUARDIAN_NOT_FOUND",
      "\u5BFE\u8C61\u306E\u5BB6\u65CF\u60C5\u5831\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002"
    );
  }
  return await runIdempotentOperation(
    request,
    env,
    session,
    "guardian-link-create",
    body,
    corsOrigin,
    requestId,
    async () => {
      const rows = await supabaseRequest(
        env,
        "shuttle_guardian_rider_links",
        {
          method: "POST",
          body: {
            facility_id: session.facilityId,
            guardian_id: guardianId,
            rider_id: riderId,
            is_primary: optionalBoolean(
              body.isPrimary,
              false,
              "\u4E3B\u9023\u7D61\u5148"
            ),
            can_view_schedule: optionalBoolean(
              body.canViewSchedule,
              true,
              "\u4E88\u5B9A\u95B2\u89A7"
            ),
            can_request_change: optionalBoolean(
              body.canRequestChange,
              true,
              "\u5909\u66F4\u4F9D\u983C"
            ),
            approved_at: (/* @__PURE__ */ new Date()).toISOString(),
            approved_by_staff_id: session.actorId
          },
          prefer: "return=representation"
        }
      );
      const link = Array.isArray(rows) ? rows[0] : null;
      await writeAuditLog(env, {
        facilityId: session.facilityId,
        actorType: session.actorType,
        actorId: session.actorId,
        action: "link_guardian_rider",
        entityType: "guardian_rider_link",
        entityId: link?.id || null,
        requestId,
        request
      });
      return {
        status: 201,
        payload: { link: publicGuardianLink(link) }
      };
    }
  );
}
__name(handleGuardianRiderLinkCreate, "handleGuardianRiderLinkCreate");
async function handleLocationList(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "driver",
    "attendant",
    "reception"
  ]);
  await enforceRateLimit(request, env, "location-list", session);
  const url = new URL(request.url);
  const riderId = optionalUuid(
    url.searchParams.get("riderId"),
    "\u5229\u7528\u8005ID"
  );
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,rider_id,location_type,location_name,postal_code,address_line1,address_line2,latitude,longitude,access_notes,is_default_pickup,is_default_dropoff,is_active,created_at,updated_at"
  );
  params.set("facility_id", `eq.${session.facilityId}`);
  if (riderId) {
    params.set("rider_id", `eq.${riderId}`);
  }
  params.set("is_active", "eq.true");
  params.set("order", "location_type.asc,location_name.asc");
  params.set("limit", String(getQueryLimit(request, 100, 300)));
  const rows = await supabaseRequest(
    env,
    `shuttle_locations?${params.toString()}`
  );
  return successResponse(
    {
      locations: (rows || []).map(publicLocation),
      count: Array.isArray(rows) ? rows.length : 0
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleLocationList, "handleLocationList");
async function handleLocationCreate(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "reception"
  ]);
  await enforceRateLimit(request, env, "location-create", session);
  const body = await readJsonObject(request);
  const locationType = requireEnum(
    body.locationType,
    "\u5834\u6240\u533A\u5206",
    ["home", "school", "facility", "other"]
  );
  const riderId = optionalUuid(body.riderId, "\u5229\u7528\u8005ID");
  if (locationType === "facility" && riderId) {
    throw new AppError(
      400,
      "FACILITY_LOCATION_OWNER",
      "\u65BD\u8A2D\u5171\u901A\u306E\u5834\u6240\u306B\u306F\u5229\u7528\u8005\u3092\u6307\u5B9A\u3067\u304D\u307E\u305B\u3093\u3002"
    );
  }
  if (locationType !== "facility" && !riderId) {
    throw new AppError(
      400,
      "RIDER_REQUIRED",
      "\u5229\u7528\u8005\u306E\u4E57\u964D\u5834\u6240\u306B\u306F\u5229\u7528\u8005\u3092\u6307\u5B9A\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  const locationName = requireString(
    body.locationName,
    "\u5834\u6240\u540D",
    1,
    100
  );
  const addressLine1 = requireString(
    body.addressLine1,
    "\u4F4F\u6240",
    1,
    250
  );
  return await runIdempotentOperation(
    request,
    env,
    session,
    "location-create",
    body,
    corsOrigin,
    requestId,
    async () => {
      const rows = await supabaseRequest(env, "shuttle_locations", {
        method: "POST",
        body: {
          facility_id: session.facilityId,
          rider_id: riderId,
          location_type: locationType,
          location_name: locationName,
          postal_code: optionalString(
            body.postalCode,
            "\u90F5\u4FBF\u756A\u53F7",
            1,
            20
          ),
          address_line1: addressLine1,
          address_line2: optionalString(
            body.addressLine2,
            "\u5EFA\u7269\u540D\u7B49",
            1,
            250
          ),
          latitude: optionalNumber(
            body.latitude,
            "\u7DEF\u5EA6",
            -90,
            90
          ),
          longitude: optionalNumber(
            body.longitude,
            "\u7D4C\u5EA6",
            -180,
            180
          ),
          access_notes: optionalString(
            body.accessNotes,
            "\u4E57\u964D\u6642\u306E\u6CE8\u610F",
            1,
            1e3
          ),
          is_default_pickup: optionalBoolean(
            body.isDefaultPickup,
            false,
            "\u6A19\u6E96\u4E57\u8ECA\u5834\u6240"
          ),
          is_default_dropoff: optionalBoolean(
            body.isDefaultDropoff,
            false,
            "\u6A19\u6E96\u964D\u8ECA\u5834\u6240"
          ),
          is_active: optionalBoolean(body.isActive, true, "\u6709\u52B9\u72B6\u614B")
        },
        prefer: "return=representation"
      });
      const location = Array.isArray(rows) ? rows[0] : null;
      await writeAuditLog(env, {
        facilityId: session.facilityId,
        actorType: session.actorType,
        actorId: session.actorId,
        action: "create_location",
        entityType: "location",
        entityId: location?.id || null,
        requestId,
        request
      });
      return {
        status: 201,
        payload: { location: publicLocation(location) }
      };
    }
  );
}
__name(handleLocationCreate, "handleLocationCreate");
async function handleLocationUpdate(request, env, corsOrigin, requestId, locationId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "reception"
  ]);
  await enforceRateLimit(request, env, "location-update", session);
  const body = await readJsonObject(request);
  const expectedUpdatedAt = requireIsoTimestamp(
    body.expectedUpdatedAt,
    "\u66F4\u65B0\u524D\u65E5\u6642"
  );
  const changes = {};
  const mappings = [
    ["locationName", "location_name", "\u5834\u6240\u540D", 1, 100],
    ["postalCode", "postal_code", "\u90F5\u4FBF\u756A\u53F7", 1, 20],
    ["addressLine1", "address_line1", "\u4F4F\u6240", 1, 250],
    ["addressLine2", "address_line2", "\u5EFA\u7269\u540D\u7B49", 1, 250],
    ["accessNotes", "access_notes", "\u4E57\u964D\u6642\u306E\u6CE8\u610F", 1, 1e3]
  ];
  for (const [input, column, label, min, max] of mappings) {
    if (body[input] !== void 0) {
      changes[column] = input === "locationName" || input === "addressLine1" ? requireString(body[input], label, min, max) : optionalString(body[input], label, min, max);
    }
  }
  if (body.latitude !== void 0) {
    changes.latitude = optionalNumber(
      body.latitude,
      "\u7DEF\u5EA6",
      -90,
      90
    );
  }
  if (body.longitude !== void 0) {
    changes.longitude = optionalNumber(
      body.longitude,
      "\u7D4C\u5EA6",
      -180,
      180
    );
  }
  if (body.isDefaultPickup !== void 0) {
    changes.is_default_pickup = requireBoolean(
      body.isDefaultPickup,
      "\u6A19\u6E96\u4E57\u8ECA\u5834\u6240"
    );
  }
  if (body.isDefaultDropoff !== void 0) {
    changes.is_default_dropoff = requireBoolean(
      body.isDefaultDropoff,
      "\u6A19\u6E96\u964D\u8ECA\u5834\u6240"
    );
  }
  if (body.isActive !== void 0) {
    changes.is_active = requireBoolean(body.isActive, "\u6709\u52B9\u72B6\u614B");
  }
  assertHasChanges(changes);
  const params = new URLSearchParams();
  params.set("id", `eq.${locationId}`);
  params.set("facility_id", `eq.${session.facilityId}`);
  params.set("updated_at", `eq.${expectedUpdatedAt}`);
  const rows = await supabaseRequest(
    env,
    `shuttle_locations?${params.toString()}`,
    {
      method: "PATCH",
      body: changes,
      prefer: "return=representation"
    }
  );
  const location = Array.isArray(rows) ? rows[0] : null;
  if (!location) {
    throw staleUpdateError();
  }
  await writeAuditLog(env, {
    facilityId: session.facilityId,
    actorType: session.actorType,
    actorId: session.actorId,
    action: "update_location",
    entityType: "location",
    entityId: locationId,
    requestId,
    request
  });
  return successResponse(
    { location: publicLocation(location) },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleLocationUpdate, "handleLocationUpdate");
async function handleRegularScheduleList(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "driver",
    "attendant",
    "reception"
  ]);
  await enforceRateLimit(request, env, "schedule-list", session);
  const url = new URL(request.url);
  const riderId = optionalUuid(
    url.searchParams.get("riderId"),
    "\u5229\u7528\u8005ID"
  );
  const dayOfWeekValue = url.searchParams.get("dayOfWeek");
  const dayOfWeek = dayOfWeekValue === null ? null : requireInteger(Number(dayOfWeekValue), "\u66DC\u65E5", 0, 6);
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,rider_id,day_of_week,service_type,route_group_code,pickup_location_id,dropoff_location_id,scheduled_pickup_time,scheduled_dropoff_time,effective_from,effective_to,notes,is_active,created_at,updated_at"
  );
  params.set("facility_id", `eq.${session.facilityId}`);
  if (riderId) {
    params.set("rider_id", `eq.${riderId}`);
  }
  if (dayOfWeek !== null) {
    params.set("day_of_week", `eq.${dayOfWeek}`);
  }
  params.set("order", "day_of_week.asc,scheduled_pickup_time.asc");
  params.set("limit", String(getQueryLimit(request, 100, 500)));
  const rows = await supabaseRequest(
    env,
    `shuttle_regular_schedules?${params.toString()}`
  );
  return successResponse(
    {
      regularSchedules: (rows || []).map(publicRegularSchedule),
      count: Array.isArray(rows) ? rows.length : 0
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleRegularScheduleList, "handleRegularScheduleList");
async function handleRegularScheduleCreate(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "reception"
  ]);
  await enforceRateLimit(request, env, "schedule-create", session);
  const body = await readJsonObject(request);
  const payload = {
    facility_id: session.facilityId,
    rider_id: requireUuid(body.riderId, "\u5229\u7528\u8005ID"),
    day_of_week: requireInteger(body.dayOfWeek, "\u66DC\u65E5", 0, 6),
    service_type: requireEnum(
      body.serviceType,
      "\u9001\u8FCE\u533A\u5206",
      ["pickup", "dropoff", "transfer"]
    ),
    route_group_code: requireCode(
      body.routeGroupCode || "A",
      "\u30EB\u30FC\u30C8\u30B3\u30FC\u30C9",
      30
    ),
    pickup_location_id: requireUuid(
      body.pickupLocationId,
      "\u4E57\u8ECA\u5834\u6240ID"
    ),
    dropoff_location_id: requireUuid(
      body.dropoffLocationId,
      "\u964D\u8ECA\u5834\u6240ID"
    ),
    scheduled_pickup_time: requireTime(
      body.scheduledPickupTime,
      "\u4E57\u8ECA\u4E88\u5B9A\u6642\u523B"
    ),
    scheduled_dropoff_time: requireTime(
      body.scheduledDropoffTime,
      "\u964D\u8ECA\u4E88\u5B9A\u6642\u523B"
    ),
    effective_from: requireDate(body.effectiveFrom, "\u9069\u7528\u958B\u59CB\u65E5"),
    effective_to: optionalDate(body.effectiveTo, "\u9069\u7528\u7D42\u4E86\u65E5"),
    notes: optionalString(body.notes, "\u5099\u8003", 1, 1e3),
    is_active: optionalBoolean(body.isActive, true, "\u6709\u52B9\u72B6\u614B")
  };
  await assertRegularScheduleRules(
    env,
    session.facilityId,
    payload.scheduled_pickup_time,
    payload.scheduled_dropoff_time,
    payload.effective_from,
    payload.effective_to
  );
  return await runIdempotentOperation(
    request,
    env,
    session,
    "schedule-create",
    body,
    corsOrigin,
    requestId,
    async () => {
      const rows = await supabaseRequest(
        env,
        "shuttle_regular_schedules",
        {
          method: "POST",
          body: payload,
          prefer: "return=representation"
        }
      );
      const schedule = Array.isArray(rows) ? rows[0] : null;
      await writeAuditLog(env, {
        facilityId: session.facilityId,
        actorType: session.actorType,
        actorId: session.actorId,
        action: "create_regular_schedule",
        entityType: "regular_schedule",
        entityId: schedule?.id || null,
        requestId,
        request
      });
      return {
        status: 201,
        payload: {
          regularSchedule: publicRegularSchedule(schedule)
        }
      };
    }
  );
}
__name(handleRegularScheduleCreate, "handleRegularScheduleCreate");
async function handleRegularScheduleUpdate(request, env, corsOrigin, requestId, scheduleId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "reception"
  ]);
  await enforceRateLimit(request, env, "schedule-update", session);
  const body = await readJsonObject(request);
  const expectedUpdatedAt = requireIsoTimestamp(
    body.expectedUpdatedAt,
    "\u66F4\u65B0\u524D\u65E5\u6642"
  );
  const changes = {};
  const uuidFields = [
    ["pickupLocationId", "pickup_location_id", "\u4E57\u8ECA\u5834\u6240ID"],
    ["dropoffLocationId", "dropoff_location_id", "\u964D\u8ECA\u5834\u6240ID"]
  ];
  for (const [input, column, label] of uuidFields) {
    if (body[input] !== void 0) {
      changes[column] = requireUuid(body[input], label);
    }
  }
  if (body.dayOfWeek !== void 0) {
    changes.day_of_week = requireInteger(body.dayOfWeek, "\u66DC\u65E5", 0, 6);
  }
  if (body.serviceType !== void 0) {
    changes.service_type = requireEnum(
      body.serviceType,
      "\u9001\u8FCE\u533A\u5206",
      ["pickup", "dropoff", "transfer"]
    );
  }
  if (body.routeGroupCode !== void 0) {
    changes.route_group_code = requireCode(
      body.routeGroupCode,
      "\u30EB\u30FC\u30C8\u30B3\u30FC\u30C9",
      30
    );
  }
  if (body.scheduledPickupTime !== void 0) {
    changes.scheduled_pickup_time = requireTime(
      body.scheduledPickupTime,
      "\u4E57\u8ECA\u4E88\u5B9A\u6642\u523B"
    );
  }
  if (body.scheduledDropoffTime !== void 0) {
    changes.scheduled_dropoff_time = requireTime(
      body.scheduledDropoffTime,
      "\u964D\u8ECA\u4E88\u5B9A\u6642\u523B"
    );
  }
  if (body.effectiveFrom !== void 0) {
    changes.effective_from = requireDate(
      body.effectiveFrom,
      "\u9069\u7528\u958B\u59CB\u65E5"
    );
  }
  if (body.effectiveTo !== void 0) {
    changes.effective_to = optionalDate(
      body.effectiveTo,
      "\u9069\u7528\u7D42\u4E86\u65E5"
    );
  }
  if (body.notes !== void 0) {
    changes.notes = optionalString(body.notes, "\u5099\u8003", 1, 1e3);
  }
  if (body.isActive !== void 0) {
    changes.is_active = requireBoolean(body.isActive, "\u6709\u52B9\u72B6\u614B");
  }
  assertHasChanges(changes);
  const currentParams = new URLSearchParams();
  currentParams.set(
    "select",
    "scheduled_pickup_time,scheduled_dropoff_time,effective_from,effective_to"
  );
  currentParams.set("id", `eq.${scheduleId}`);
  currentParams.set("facility_id", `eq.${session.facilityId}`);
  currentParams.set("limit", "1");
  const currentRows = await supabaseRequest(
    env,
    `shuttle_regular_schedules?${currentParams.toString()}`
  );
  const current = Array.isArray(currentRows) ? currentRows[0] : null;
  if (!current) {
    throw new AppError(
      404,
      "REGULAR_SCHEDULE_NOT_FOUND",
      "\u5BFE\u8C61\u306E\u5B9A\u671F\u9001\u8FCE\u4E88\u5B9A\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002"
    );
  }
  await assertRegularScheduleRules(
    env,
    session.facilityId,
    changes.scheduled_pickup_time ?? current.scheduled_pickup_time,
    changes.scheduled_dropoff_time ?? current.scheduled_dropoff_time,
    changes.effective_from ?? current.effective_from,
    changes.effective_to !== void 0 ? changes.effective_to : current.effective_to
  );
  const params = new URLSearchParams();
  params.set("id", `eq.${scheduleId}`);
  params.set("facility_id", `eq.${session.facilityId}`);
  params.set("updated_at", `eq.${expectedUpdatedAt}`);
  const rows = await supabaseRequest(
    env,
    `shuttle_regular_schedules?${params.toString()}`,
    {
      method: "PATCH",
      body: changes,
      prefer: "return=representation"
    }
  );
  const schedule = Array.isArray(rows) ? rows[0] : null;
  if (!schedule) {
    throw staleUpdateError();
  }
  await writeAuditLog(env, {
    facilityId: session.facilityId,
    actorType: session.actorType,
    actorId: session.actorId,
    action: "update_regular_schedule",
    entityType: "regular_schedule",
    entityId: scheduleId,
    requestId,
    request
  });
  return successResponse(
    { regularSchedule: publicRegularSchedule(schedule) },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleRegularScheduleUpdate, "handleRegularScheduleUpdate");
async function handleRunList(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "driver",
    "attendant",
    "reception"
  ]);
  await enforceRateLimit(request, env, "run-list", session);
  const url = new URL(request.url);
  const serviceDate = requireDate(
    url.searchParams.get("serviceDate"),
    "\u9001\u8FCE\u65E5"
  );
  const runs = await loadRunsForDate(
    env,
    session.facilityId,
    serviceDate,
    session
  );
  return successResponse(
    {
      serviceDate,
      runs,
      count: runs.length
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleRunList, "handleRunList");
async function handleRunDetail(request, env, corsOrigin, requestId, runId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "driver",
    "attendant",
    "reception"
  ]);
  await enforceRateLimit(request, env, "run-detail", session);
  await assertRunAccess(env, session, runId);
  const run = await loadRunDetail(
    env,
    session.facilityId,
    runId
  );
  return successResponse(
    { run },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleRunDetail, "handleRunDetail");
async function handleRunGenerate(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher"
  ]);
  await enforceRateLimit(request, env, "run-generate", session);
  const actorStaffId = requireStaffActor(session);
  const body = await readJsonObject(request);
  const serviceDate = requireDate(body.serviceDate, "\u9001\u8FCE\u65E5");
  assertNotPastJstDate(serviceDate, "\u904E\u53BB\u65E5\u306E\u9001\u8FCE\u4FBF\u306F\u751F\u6210\u3067\u304D\u307E\u305B\u3093\u3002");
  return await runIdempotentOperation(
    request,
    env,
    session,
    "run-generate",
    body,
    corsOrigin,
    requestId,
    async () => {
      const generated = await supabaseRpc(
        env,
        "shuttle_generate_daily_runs",
        {
          p_facility_id: session.facilityId,
          p_service_date: serviceDate,
          p_actor_staff_id: actorStaffId
        }
      );
      const runs = await loadRunsForDate(
        env,
        session.facilityId,
        serviceDate,
        session
      );
      return {
        status: 200,
        payload: {
          generated,
          serviceDate,
          runs
        }
      };
    }
  );
}
__name(handleRunGenerate, "handleRunGenerate");
async function handleRunUpdate(request, env, corsOrigin, requestId, runId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher"
  ]);
  await enforceRateLimit(request, env, "run-update", session);
  const body = await readJsonObject(request);
  const expectedVersion = requireInteger(
    body.expectedVersion,
    "\u66F4\u65B0\u524D\u30D0\u30FC\u30B8\u30E7\u30F3",
    1,
    2147483646
  );
  const changes = {
    version: expectedVersion + 1
  };
  if (body.vehicleId !== void 0) {
    changes.vehicle_id = optionalUuid(body.vehicleId, "\u8ECA\u4E21ID");
  }
  if (body.runStatus !== void 0) {
    changes.run_status = requireEnum(
      body.runStatus,
      "\u904B\u884C\u72B6\u614B",
      ["planned", "ready", "in_progress", "completed", "cancelled"]
    );
  }
  if (body.scheduledStartAt !== void 0) {
    changes.scheduled_start_at = requireIsoTimestamp(
      body.scheduledStartAt,
      "\u958B\u59CB\u4E88\u5B9A\u65E5\u6642"
    );
  }
  if (body.scheduledEndAt !== void 0) {
    changes.scheduled_end_at = requireIsoTimestamp(
      body.scheduledEndAt,
      "\u7D42\u4E86\u4E88\u5B9A\u65E5\u6642"
    );
  }
  if (body.notes !== void 0) {
    changes.notes = optionalString(body.notes, "\u5099\u8003", 1, 2e3);
  }
  if (Object.keys(changes).length === 1) {
    throw new AppError(
      400,
      "NO_CHANGES",
      "\u5909\u66F4\u3059\u308B\u5185\u5BB9\u3092\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  const params = new URLSearchParams();
  params.set("id", `eq.${runId}`);
  params.set("facility_id", `eq.${session.facilityId}`);
  params.set("version", `eq.${expectedVersion}`);
  const rows = await supabaseRequest(
    env,
    `shuttle_runs?${params.toString()}`,
    {
      method: "PATCH",
      body: changes,
      prefer: "return=representation"
    }
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) {
    throw staleUpdateError();
  }
  await writeAuditLog(env, {
    facilityId: session.facilityId,
    actorType: session.actorType,
    actorId: session.actorId,
    action: "update_run",
    entityType: "run",
    entityId: runId,
    requestId,
    request
  });
  const run = await loadRunDetail(
    env,
    session.facilityId,
    runId
  );
  return successResponse(
    { run },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleRunUpdate, "handleRunUpdate");
async function handleRunStaffAssign(request, env, corsOrigin, requestId, runId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher"
  ]);
  await enforceRateLimit(request, env, "run-staff-assign", session);
  const body = await readJsonObject(request);
  const staffId = requireUuid(body.staffId, "\u30B9\u30BF\u30C3\u30D5ID");
  const duty = requireEnum(
    body.duty,
    "\u62C5\u5F53\u533A\u5206",
    ["driver", "attendant"]
  );
  return await runIdempotentOperation(
    request,
    env,
    session,
    "run-staff-assign",
    { runId, ...body },
    corsOrigin,
    requestId,
    async () => {
      const rows = await supabaseRequest(env, "shuttle_run_staff", {
        method: "POST",
        body: {
          facility_id: session.facilityId,
          run_id: runId,
          staff_id: staffId,
          duty
        },
        prefer: "return=representation"
      });
      const assignment = Array.isArray(rows) ? rows[0] : null;
      await writeAuditLog(env, {
        facilityId: session.facilityId,
        actorType: session.actorType,
        actorId: session.actorId,
        action: "assign_run_staff",
        entityType: "run",
        entityId: runId,
        requestId,
        request
      });
      return {
        status: 201,
        payload: {
          assignment: {
            runId: assignment?.run_id || runId,
            staffId: assignment?.staff_id || staffId,
            duty: assignment?.duty || duty
          }
        }
      };
    }
  );
}
__name(handleRunStaffAssign, "handleRunStaffAssign");
async function handleRunStaffRemove(request, env, corsOrigin, requestId, runId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher"
  ]);
  await enforceRateLimit(request, env, "run-staff-remove", session);
  const body = await readJsonObject(request);
  const staffId = requireUuid(body.staffId, "\u30B9\u30BF\u30C3\u30D5ID");
  const duty = requireEnum(
    body.duty,
    "\u62C5\u5F53\u533A\u5206",
    ["driver", "attendant"]
  );
  return await runIdempotentOperation(
    request,
    env,
    session,
    "run-staff-remove",
    { runId, ...body },
    corsOrigin,
    requestId,
    async () => {
      const params = new URLSearchParams();
      params.set("facility_id", `eq.${session.facilityId}`);
      params.set("run_id", `eq.${runId}`);
      params.set("staff_id", `eq.${staffId}`);
      params.set("duty", `eq.${duty}`);
      const rows = await supabaseRequest(
        env,
        `shuttle_run_staff?${params.toString()}`,
        {
          method: "DELETE",
          prefer: "return=representation"
        }
      );
      if (!Array.isArray(rows) || rows.length === 0) {
        throw new AppError(
          404,
          "ASSIGNMENT_NOT_FOUND",
          "\u89E3\u9664\u3059\u308B\u62C5\u5F53\u5272\u5F53\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002"
        );
      }
      await writeAuditLog(env, {
        facilityId: session.facilityId,
        actorType: session.actorType,
        actorId: session.actorId,
        action: "remove_run_staff",
        entityType: "run",
        entityId: runId,
        requestId,
        request
      });
      return {
        status: 200,
        payload: {
          removed: true,
          runId,
          staffId,
          duty
        }
      };
    }
  );
}
__name(handleRunStaffRemove, "handleRunStaffRemove");
async function handleRideEvent(request, env, corsOrigin, requestId, stopId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "driver",
    "attendant"
  ]);
  await enforceRateLimit(request, env, "ride-event", session);
  const actorStaffId = requireStaffActor(session);
  const body = await readJsonObject(request);
  const eventType = requireEnum(
    body.eventType,
    "\u9001\u8FCE\u30A4\u30D9\u30F3\u30C8",
    [
      "confirm",
      "en_route",
      "boarded",
      "no_show",
      "arrived",
      "handed_over",
      "completed",
      "cancelled"
    ]
  );
  const idempotencyKey = requireIdempotencyKey(request, body);
  const result = await supabaseRpc(
    env,
    "shuttle_register_ride_event",
    {
      p_stop_id: stopId,
      p_event_type: eventType,
      p_actor_staff_id: actorStaffId,
      p_idempotency_key: idempotencyKey,
      p_event_at: optionalIsoTimestamp(body.eventAt, "\u5B9F\u65BD\u65E5\u6642"),
      p_notes: optionalString(body.notes, "\u5099\u8003", 1, 1e3)
    }
  );
  return successResponse(
    { rideEvent: result },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleRideEvent, "handleRideEvent");
async function handleStopStatusCorrection(request, env, corsOrigin, requestId, stopId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher"
  ]);
  await enforceRateLimit(request, env, "stop-correction", session);
  const actorStaffId = requireStaffActor(session);
  const body = await readJsonObject(request);
  const correctedStatus = requireEnum(
    body.correctedStatus,
    "\u8A02\u6B63\u5F8C\u72B6\u614B",
    [
      "planned",
      "confirmed",
      "en_route",
      "boarded",
      "no_show",
      "arrived",
      "handed_over",
      "completed",
      "cancelled"
    ]
  );
  const reason = requireString(body.reason, "\u8A02\u6B63\u7406\u7531", 5, 1e3);
  const result = await supabaseRpc(
    env,
    "shuttle_admin_correct_stop_status",
    {
      p_stop_id: stopId,
      p_corrected_status: correctedStatus,
      p_actor_staff_id: actorStaffId,
      p_reason: reason
    }
  );
  return successResponse(
    { correction: result },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleStopStatusCorrection, "handleStopStatusCorrection");
async function handleChangeRequestList(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "reception",
    "guardian"
  ]);
  await enforceRateLimit(request, env, "change-request-list", session);
  const url = new URL(request.url);
  const status = optionalEnum(
    url.searchParams.get("status"),
    "\u4F9D\u983C\u72B6\u614B",
    ["pending", "approved", "rejected", "cancelled"],
    null
  );
  const serviceDate = optionalDate(
    url.searchParams.get("serviceDate"),
    "\u9001\u8FCE\u65E5"
  );
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,rider_id,guardian_id,requested_by_staff_id,service_date,request_type,requested_changes,request_status,reviewed_by_staff_id,reviewed_at,review_notes,created_at,updated_at"
  );
  params.set("facility_id", `eq.${session.facilityId}`);
  if (session.role === "guardian") {
    params.set("guardian_id", `eq.${session.actorId}`);
  }
  if (status) {
    params.set("request_status", `eq.${status}`);
  }
  if (serviceDate) {
    params.set("service_date", `eq.${serviceDate}`);
  }
  params.set("order", "service_date.asc,created_at.asc");
  params.set("limit", String(getQueryLimit(request, 100, 500)));
  const rows = await supabaseRequest(
    env,
    `shuttle_change_requests?${params.toString()}`
  );
  return successResponse(
    {
      changeRequests: (rows || []).map(publicChangeRequest),
      count: Array.isArray(rows) ? rows.length : 0
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleChangeRequestList, "handleChangeRequestList");
async function handleChangeRequestCreate(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "reception",
    "guardian"
  ]);
  await enforceRateLimit(request, env, "change-request-create", session);
  const body = await readJsonObject(request);
  const riderId = requireUuid(body.riderId, "\u5229\u7528\u8005ID");
  const serviceDate = requireDate(body.serviceDate, "\u9001\u8FCE\u65E5");
  assertNotPastJstDate(
    serviceDate,
    "\u904E\u53BB\u65E5\u306E\u9001\u8FCE\u5909\u66F4\u306F\u53D7\u3051\u4ED8\u3051\u3067\u304D\u307E\u305B\u3093\u3002"
  );
  const requestType = requireEnum(
    body.requestType,
    "\u4F9D\u983C\u7A2E\u5225",
    [
      "absence",
      "time_change",
      "location_change",
      "one_way",
      "temporary_use",
      "other"
    ]
  );
  const requestedChanges = validateRequestedChanges(
    requestType,
    body.requestedChanges,
    "\u5909\u66F4\u5185\u5BB9"
  );
  const idempotencyKey = requireIdempotencyKey(request, body);
  const isGuardian = session.role === "guardian";
  if (isGuardian) {
    await assertGuardianCanChangeRider(
      env,
      session.facilityId,
      session.actorId,
      riderId
    );
  }
  const actorStaffId = isGuardian ? null : requireStaffActor(session);
  return await runIdempotentOperation(
    request,
    env,
    session,
    "change-request-create",
    body,
    corsOrigin,
    requestId,
    async () => {
      const rows = await supabaseRequest(
        env,
        "shuttle_change_requests",
        {
          method: "POST",
          body: {
            facility_id: session.facilityId,
            rider_id: riderId,
            guardian_id: isGuardian ? session.actorId : null,
            requested_by_staff_id: actorStaffId,
            service_date: serviceDate,
            request_type: requestType,
            requested_changes: requestedChanges,
            request_status: "pending",
            idempotency_key: idempotencyKey
          },
          prefer: "return=representation"
        }
      );
      const changeRequest = Array.isArray(rows) ? rows[0] : null;
      await writeAuditLog(env, {
        facilityId: session.facilityId,
        actorType: session.actorType,
        actorId: session.actorId,
        action: "create_change_request",
        entityType: "change_request",
        entityId: changeRequest?.id || null,
        requestId,
        request
      });
      return {
        status: 201,
        payload: {
          changeRequest: publicChangeRequest(changeRequest)
        }
      };
    }
  );
}
__name(handleChangeRequestCreate, "handleChangeRequestCreate");
async function handleChangeRequestReview(request, env, corsOrigin, requestId, changeRequestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher"
  ]);
  await enforceRateLimit(request, env, "change-request-review", session);
  const actorStaffId = requireStaffActor(session);
  const body = await readJsonObject(request);
  const decision = requireEnum(
    body.decision,
    "\u78BA\u8A8D\u7D50\u679C",
    ["approved", "rejected"]
  );
  const expectedUpdatedAt = requireIsoTimestamp(
    body.expectedUpdatedAt,
    "\u66F4\u65B0\u524D\u65E5\u6642"
  );
  const reviewNotes = optionalString(
    body.reviewNotes,
    "\u78BA\u8A8D\u30E1\u30E2",
    1,
    1e3
  );
  return await runIdempotentOperation(
    request,
    env,
    session,
    "change-request-review",
    { changeRequestId, ...body },
    corsOrigin,
    requestId,
    async () => {
      const params = new URLSearchParams();
      params.set("id", `eq.${changeRequestId}`);
      params.set("facility_id", `eq.${session.facilityId}`);
      params.set("request_status", "eq.pending");
      params.set("updated_at", `eq.${expectedUpdatedAt}`);
      const rows = await supabaseRequest(
        env,
        `shuttle_change_requests?${params.toString()}`,
        {
          method: "PATCH",
          body: {
            request_status: decision,
            reviewed_by_staff_id: actorStaffId,
            reviewed_at: (/* @__PURE__ */ new Date()).toISOString(),
            review_notes: reviewNotes
          },
          prefer: "return=representation"
        }
      );
      const changeRequest = Array.isArray(rows) ? rows[0] : null;
      if (!changeRequest) {
        throw staleUpdateError();
      }
      await writeAuditLog(env, {
        facilityId: session.facilityId,
        actorType: session.actorType,
        actorId: session.actorId,
        action: "review_change_request",
        entityType: "change_request",
        entityId: changeRequestId,
        requestId,
        request
      });
      return {
        status: 200,
        payload: {
          changeRequest: publicChangeRequest(changeRequest)
        }
      };
    }
  );
}
__name(handleChangeRequestReview, "handleChangeRequestReview");
async function handleTodayDashboard(request, env, corsOrigin, requestId) {
  const session = await requireSession(request, env, [
    "admin",
    "dispatcher",
    "driver",
    "attendant",
    "reception"
  ]);
  await enforceRateLimit(request, env, "today-dashboard", session);
  const url = new URL(request.url);
  const serviceDate = optionalDate(
    url.searchParams.get("serviceDate"),
    "\u9001\u8FCE\u65E5"
  ) || jstDateString(/* @__PURE__ */ new Date());
  const runs = await loadRunsForDate(
    env,
    session.facilityId,
    serviceDate,
    session
  );
  const changeParams = new URLSearchParams();
  changeParams.set("select", "id");
  changeParams.set("facility_id", `eq.${session.facilityId}`);
  changeParams.set("request_status", "eq.pending");
  changeParams.set("service_date", `eq.${serviceDate}`);
  changeParams.set("limit", "1000");
  const incidentParams = new URLSearchParams();
  incidentParams.set("select", "id,severity,incident_status");
  incidentParams.set("facility_id", `eq.${session.facilityId}`);
  incidentParams.set("incident_status", "in.(open,handling)");
  incidentParams.set("limit", "1000");
  const [changes, incidents] = await Promise.all([
    supabaseRequest(
      env,
      `shuttle_change_requests?${changeParams.toString()}`
    ),
    supabaseRequest(
      env,
      `shuttle_incidents?${incidentParams.toString()}`
    )
  ]);
  const stops = runs.flatMap((run) => run.stops || []);
  const statusCounts = {};
  for (const stop of stops) {
    statusCounts[stop.stopStatus] = (statusCounts[stop.stopStatus] || 0) + 1;
  }
  return successResponse(
    {
      dashboard: {
        serviceDate,
        runCount: runs.length,
        riderStopCount: stops.length,
        pendingChangeRequestCount: (changes || []).length,
        openIncidentCount: (incidents || []).length,
        emergencyIncidentCount: (incidents || []).filter(
          (incident) => incident.severity === "emergency"
        ).length,
        statusCounts,
        runs
      }
    },
    200,
    corsOrigin,
    requestId
  );
}
__name(handleTodayDashboard, "handleTodayDashboard");
async function loadRunsForDate(env, facilityId, serviceDate, session) {
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,service_date,run_code,service_type,route_group_code,scheduled_start_at,scheduled_end_at,actual_start_at,actual_end_at,vehicle_id,run_status,notes,version,created_at,updated_at"
  );
  params.set("facility_id", `eq.${facilityId}`);
  params.set("service_date", `eq.${serviceDate}`);
  params.set("order", "scheduled_start_at.asc,run_code.asc");
  params.set("limit", "500");
  let runRows = await supabaseRequest(
    env,
    `shuttle_runs?${params.toString()}`
  );
  runRows = Array.isArray(runRows) ? runRows : [];
  if (["driver", "attendant"].includes(session.role) && session.actorId) {
    const assignmentParams = new URLSearchParams();
    assignmentParams.set("select", "run_id");
    assignmentParams.set("facility_id", `eq.${facilityId}`);
    assignmentParams.set("staff_id", `eq.${session.actorId}`);
    assignmentParams.set("duty", `eq.${session.role}`);
    const assignedRows = await supabaseRequest(
      env,
      `shuttle_run_staff?${assignmentParams.toString()}`
    );
    const allowedRunIds = new Set(
      (assignedRows || []).map((row) => row.run_id)
    );
    runRows = runRows.filter((run) => allowedRunIds.has(run.id));
  }
  return await hydrateRuns(env, facilityId, runRows);
}
__name(loadRunsForDate, "loadRunsForDate");
async function loadRunDetail(env, facilityId, runId) {
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,service_date,run_code,service_type,route_group_code,scheduled_start_at,scheduled_end_at,actual_start_at,actual_end_at,vehicle_id,run_status,notes,version,created_at,updated_at"
  );
  params.set("id", `eq.${runId}`);
  params.set("facility_id", `eq.${facilityId}`);
  params.set("limit", "1");
  const rows = await supabaseRequest(
    env,
    `shuttle_runs?${params.toString()}`
  );
  if (!Array.isArray(rows) || !rows[0]) {
    throw new AppError(
      404,
      "RUN_NOT_FOUND",
      "\u5BFE\u8C61\u306E\u9001\u8FCE\u4FBF\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002"
    );
  }
  const hydrated = await hydrateRuns(env, facilityId, [rows[0]]);
  return hydrated[0];
}
__name(loadRunDetail, "loadRunDetail");
async function hydrateRuns(env, facilityId, runRows) {
  if (!Array.isArray(runRows) || runRows.length === 0) {
    return [];
  }
  const runIds = runRows.map((row) => row.id);
  const stopParams = new URLSearchParams();
  stopParams.set(
    "select",
    "id,run_id,rider_id,regular_schedule_id,stop_order,pickup_location_id,dropoff_location_id,planned_pickup_at,planned_dropoff_at,actual_boarded_at,actual_arrived_at,actual_handed_over_at,actual_completed_at,stop_status,seat_units,wheelchair_units,support_summary,handover_notes,version,updated_at"
  );
  stopParams.set("facility_id", `eq.${facilityId}`);
  stopParams.set("run_id", `in.(${runIds.join(",")})`);
  stopParams.set("order", "stop_order.asc");
  stopParams.set("limit", "5000");
  const assignmentParams = new URLSearchParams();
  assignmentParams.set(
    "select",
    "run_id,staff_id,duty,created_at"
  );
  assignmentParams.set("facility_id", `eq.${facilityId}`);
  assignmentParams.set("run_id", `in.(${runIds.join(",")})`);
  assignmentParams.set("limit", "2000");
  const [stopRowsRaw, assignmentRowsRaw] = await Promise.all([
    supabaseRequest(
      env,
      `shuttle_stops?${stopParams.toString()}`
    ),
    supabaseRequest(
      env,
      `shuttle_run_staff?${assignmentParams.toString()}`
    )
  ]);
  const stopRows = Array.isArray(stopRowsRaw) ? stopRowsRaw : [];
  const assignmentRows = Array.isArray(assignmentRowsRaw) ? assignmentRowsRaw : [];
  const riderIds = [...new Set(stopRows.map((row) => row.rider_id))];
  const vehicleIds = [
    ...new Set(
      runRows.map((row) => row.vehicle_id).filter(Boolean)
    )
  ];
  const staffIds = [
    ...new Set(assignmentRows.map((row) => row.staff_id))
  ];
  const pickupLocationIds = stopRows.map(
    (row) => row.pickup_location_id
  );
  const dropoffLocationIds = stopRows.map(
    (row) => row.dropoff_location_id
  );
  const locationIds = [
    .../* @__PURE__ */ new Set([...pickupLocationIds, ...dropoffLocationIds])
  ];
  const [riderRows, vehicleRows, staffRows, locationRows] = await Promise.all([
    fetchRowsByIds(
      env,
      "shuttle_riders",
      facilityId,
      riderIds,
      "id,rider_code,full_name,full_name_kana,transport_support_level,uses_wheelchair,requires_handover,transport_notes,is_active,updated_at"
    ),
    fetchRowsByIds(
      env,
      "shuttle_vehicles",
      facilityId,
      vehicleIds,
      "id,vehicle_code,vehicle_name,plate_number,passenger_capacity,wheelchair_capacity,has_lift,vehicle_status,is_active,updated_at"
    ),
    fetchRowsByIds(
      env,
      "shuttle_staff",
      facilityId,
      staffIds,
      "id,staff_code,full_name,staff_role,is_active,updated_at"
    ),
    fetchRowsByIds(
      env,
      "shuttle_locations",
      facilityId,
      locationIds,
      "id,location_type,location_name,address_line1,address_line2,access_notes,is_active,updated_at"
    )
  ]);
  const riders = new Map(riderRows.map((row) => [row.id, row]));
  const vehicles = new Map(vehicleRows.map((row) => [row.id, row]));
  const staff = new Map(staffRows.map((row) => [row.id, row]));
  const locations = new Map(
    locationRows.map((row) => [row.id, row])
  );
  const stopsByRun = /* @__PURE__ */ new Map();
  for (const row of stopRows) {
    const collection = stopsByRun.get(row.run_id) || [];
    collection.push(
      publicStop(
        row,
        riders.get(row.rider_id),
        locations.get(row.pickup_location_id),
        locations.get(row.dropoff_location_id)
      )
    );
    stopsByRun.set(row.run_id, collection);
  }
  const assignmentsByRun = /* @__PURE__ */ new Map();
  for (const row of assignmentRows) {
    const collection = assignmentsByRun.get(row.run_id) || [];
    collection.push({
      staffId: row.staff_id,
      duty: row.duty,
      staff: publicStaff(staff.get(row.staff_id))
    });
    assignmentsByRun.set(row.run_id, collection);
  }
  return runRows.map(
    (row) => publicRun(
      row,
      row.vehicle_id ? vehicles.get(row.vehicle_id) : null,
      assignmentsByRun.get(row.id) || [],
      stopsByRun.get(row.id) || []
    )
  );
}
__name(hydrateRuns, "hydrateRuns");
async function fetchRowsByIds(env, table, facilityId, ids, select) {
  if (!Array.isArray(ids) || ids.length === 0) {
    return [];
  }
  const params = new URLSearchParams();
  params.set("select", select);
  params.set("facility_id", `eq.${facilityId}`);
  params.set("id", `in.(${ids.join(",")})`);
  params.set("limit", String(Math.max(ids.length, 1)));
  const rows = await supabaseRequest(
    env,
    `${table}?${params.toString()}`
  );
  return Array.isArray(rows) ? rows : [];
}
__name(fetchRowsByIds, "fetchRowsByIds");
async function assertRunAccess(env, session, runId) {
  if (!["driver", "attendant"].includes(session.role)) {
    return;
  }
  if (!session.actorId) {
    throw new AppError(
      403,
      "STAFF_LOGIN_REQUIRED",
      "\u30B9\u30BF\u30C3\u30D5\u30ED\u30B0\u30A4\u30F3\u304C\u5FC5\u8981\u3067\u3059\u3002"
    );
  }
  const params = new URLSearchParams();
  params.set("select", "run_id");
  params.set("facility_id", `eq.${session.facilityId}`);
  params.set("run_id", `eq.${runId}`);
  params.set("staff_id", `eq.${session.actorId}`);
  params.set("duty", `eq.${session.role}`);
  params.set("limit", "1");
  const rows = await supabaseRequest(
    env,
    `shuttle_run_staff?${params.toString()}`
  );
  if (!Array.isArray(rows) || !rows[0]) {
    throw new AppError(
      403,
      "RUN_NOT_ASSIGNED",
      "\u62C5\u5F53\u3057\u3066\u3044\u306A\u3044\u9001\u8FCE\u4FBF\u306F\u8868\u793A\u3067\u304D\u307E\u305B\u3093\u3002"
    );
  }
}
__name(assertRunAccess, "assertRunAccess");
async function findRiderById(env, facilityId, riderId) {
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,rider_code,full_name,full_name_kana,phone,phone_normalized,transport_support_level,uses_wheelchair,requires_handover,transport_notes,emergency_contact_name,emergency_contact_phone,is_active,created_at,updated_at"
  );
  params.set("id", `eq.${riderId}`);
  params.set("facility_id", `eq.${facilityId}`);
  params.set("limit", "1");
  const rows = await supabaseRequest(
    env,
    `shuttle_riders?${params.toString()}`
  );
  const rider = Array.isArray(rows) ? rows[0] : null;
  if (!rider) {
    throw new AppError(
      404,
      "RIDER_NOT_FOUND",
      "\u5BFE\u8C61\u306E\u5229\u7528\u8005\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002"
    );
  }
  return rider;
}
__name(findRiderById, "findRiderById");
async function assertRiderNotDuplicated(env, facilityId, fullName, phone) {
  if (!phone) {
    return;
  }
  const params = new URLSearchParams();
  params.set("select", "id,rider_code,full_name");
  params.set("facility_id", `eq.${facilityId}`);
  params.set("full_name", `eq.${fullName}`);
  params.set(
    "phone_normalized",
    `eq.${normalizeJapanesePhone(phone)}`
  );
  params.set("is_active", "eq.true");
  params.set("limit", "1");
  const rows = await supabaseRequest(
    env,
    `shuttle_riders?${params.toString()}`
  );
  if (Array.isArray(rows) && rows[0]) {
    throw new AppError(
      409,
      "RIDER_DUPLICATE",
      "\u540C\u3058\u6C0F\u540D\u3068\u96FB\u8A71\u756A\u53F7\u306E\u5229\u7528\u8005\u304C\u3059\u3067\u306B\u767B\u9332\u3055\u308C\u3066\u3044\u307E\u3059\u3002"
    );
  }
}
__name(assertRiderNotDuplicated, "assertRiderNotDuplicated");
async function assertGuardianNotDuplicated(env, facilityId, fullName, phone) {
  const params = new URLSearchParams();
  params.set("select", "id,guardian_code,full_name");
  params.set("facility_id", `eq.${facilityId}`);
  params.set("full_name", `eq.${fullName}`);
  params.set(
    "phone_normalized",
    `eq.${normalizeJapanesePhone(phone)}`
  );
  params.set("is_active", "eq.true");
  params.set("limit", "1");
  const rows = await supabaseRequest(
    env,
    `shuttle_guardians?${params.toString()}`
  );
  if (Array.isArray(rows) && rows[0]) {
    throw new AppError(
      409,
      "GUARDIAN_DUPLICATE",
      "\u540C\u3058\u6C0F\u540D\u3068\u96FB\u8A71\u756A\u53F7\u306E\u5BB6\u65CF\u304C\u3059\u3067\u306B\u767B\u9332\u3055\u308C\u3066\u3044\u307E\u3059\u3002"
    );
  }
}
__name(assertGuardianNotDuplicated, "assertGuardianNotDuplicated");
async function assertGuardianCanChangeRider(env, facilityId, guardianId, riderId) {
  const params = new URLSearchParams();
  params.set("select", "id");
  params.set("facility_id", `eq.${facilityId}`);
  params.set("guardian_id", `eq.${guardianId}`);
  params.set("rider_id", `eq.${riderId}`);
  params.set("can_request_change", "eq.true");
  params.set("approved_at", "not.is.null");
  params.set("limit", "1");
  const rows = await supabaseRequest(
    env,
    `shuttle_guardian_rider_links?${params.toString()}`
  );
  if (!Array.isArray(rows) || !rows[0]) {
    throw new AppError(
      403,
      "RIDER_ACCESS_DENIED",
      "\u3053\u306E\u5229\u7528\u8005\u306E\u9001\u8FCE\u5909\u66F4\u3092\u4F9D\u983C\u3059\u308B\u6A29\u9650\u304C\u3042\u308A\u307E\u305B\u3093\u3002"
    );
  }
}
__name(assertGuardianCanChangeRider, "assertGuardianCanChangeRider");
async function assertRegularScheduleRules(env, facilityId, pickupTime, dropoffTime, effectiveFrom, effectiveTo) {
  const params = new URLSearchParams();
  params.set(
    "select",
    "schedule_step_minutes,business_start_time,business_end_time"
  );
  params.set("facility_id", `eq.${facilityId}`);
  params.set("limit", "1");
  const rows = await supabaseRequest(
    env,
    `shuttle_settings?${params.toString()}`
  );
  const settings = Array.isArray(rows) ? rows[0] : null;
  if (!settings) {
    throw new AppError(
      503,
      "FACILITY_SETTINGS_MISSING",
      "\u4E8B\u696D\u6240\u306E\u9001\u8FCE\u6642\u9593\u8A2D\u5B9A\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002"
    );
  }
  const pickupMinutes = timeToMinutes(pickupTime);
  const dropoffMinutes = timeToMinutes(dropoffTime);
  const startMinutes = timeToMinutes(settings.business_start_time);
  const endMinutes = timeToMinutes(settings.business_end_time);
  const step = Number(settings.schedule_step_minutes);
  if (pickupMinutes < startMinutes || dropoffMinutes > endMinutes) {
    throw new AppError(
      400,
      "OUTSIDE_BUSINESS_HOURS",
      "\u9001\u8FCE\u4E88\u5B9A\u6642\u523B\u304C\u4E8B\u696D\u6240\u306E\u904B\u884C\u6642\u9593\u5916\u3067\u3059\u3002"
    );
  }
  if (pickupMinutes % step !== 0 || dropoffMinutes % step !== 0) {
    throw new AppError(
      400,
      "INVALID_TIME_STEP",
      `\u9001\u8FCE\u4E88\u5B9A\u6642\u523B\u306F${step}\u5206\u5358\u4F4D\u3067\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002`
    );
  }
  if (dropoffMinutes <= pickupMinutes || dropoffMinutes - pickupMinutes > 360) {
    throw new AppError(
      400,
      "INVALID_TIME_RANGE",
      "\u964D\u8ECA\u4E88\u5B9A\u6642\u523B\u306F\u4E57\u8ECA\u4E88\u5B9A\u6642\u523B\u3088\u308A\u5F8C\u30016\u6642\u9593\u4EE5\u5185\u3067\u6307\u5B9A\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  if (effectiveTo && effectiveTo < effectiveFrom) {
    throw new AppError(
      400,
      "INVALID_EFFECTIVE_RANGE",
      "\u9069\u7528\u7D42\u4E86\u65E5\u306F\u9069\u7528\u958B\u59CB\u65E5\u4EE5\u964D\u306B\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
}
__name(assertRegularScheduleRules, "assertRegularScheduleRules");
function timeToMinutes(value) {
  if (typeof value !== "string") {
    return Number.NaN;
  }
  const parts = value.split(":").map(Number);
  return parts[0] * 60 + parts[1];
}
__name(timeToMinutes, "timeToMinutes");
async function runIdempotentOperation(request, env, session, scope, requestBody, corsOrigin, requestId, operation) {
  const idempotencyKey = requireIdempotencyKey(request, requestBody);
  const requestHash = await shortHmac(
    env.SESSION_SECRET,
    `${scope}:${stableJson(requestBody)}`
  );
  let existing = await fetchIdempotencyRecord(
    env,
    session.facilityId,
    scope,
    idempotencyKey
  );
  if (existing) {
    return resolveIdempotencyRecord(
      existing,
      requestHash,
      corsOrigin,
      requestId
    );
  }
  try {
    await supabaseRequest(env, "shuttle_idempotency_keys", {
      method: "POST",
      body: {
        facility_id: session.facilityId,
        scope,
        idempotency_key: idempotencyKey,
        request_hash: requestHash,
        processing_status: "processing",
        expires_at: new Date(
          Date.now() + 24 * 60 * 60 * 1e3
        ).toISOString()
      },
      prefer: "return=minimal"
    });
  } catch (error) {
    if (error instanceof AppError && error.status === 409) {
      existing = await fetchIdempotencyRecord(
        env,
        session.facilityId,
        scope,
        idempotencyKey
      );
      if (existing) {
        return resolveIdempotencyRecord(
          existing,
          requestHash,
          corsOrigin,
          requestId
        );
      }
    }
    throw error;
  }
  try {
    const result = await operation(idempotencyKey);
    const responseBody = {
      ok: true,
      ...result.payload
    };
    await updateIdempotencyRecord(
      env,
      session.facilityId,
      scope,
      idempotencyKey,
      {
        processing_status: "completed",
        response_status: result.status,
        response_body: responseBody
      }
    );
    return successResponse(
      result.payload,
      result.status,
      corsOrigin,
      requestId
    );
  } catch (error) {
    const appError = normalizeError(error);
    try {
      await updateIdempotencyRecord(
        env,
        session.facilityId,
        scope,
        idempotencyKey,
        {
          processing_status: "failed",
          response_status: appError.status,
          response_body: {
            ok: false,
            error: {
              code: appError.code,
              message: appError.message
            }
          }
        }
      );
    } catch (updateError) {
      logError(
        normalizeError(updateError),
        requestId,
        request
      );
    }
    throw appError;
  }
}
__name(runIdempotentOperation, "runIdempotentOperation");
async function fetchIdempotencyRecord(env, facilityId, scope, idempotencyKey) {
  const params = new URLSearchParams();
  params.set(
    "select",
    "request_hash,processing_status,response_status,response_body,expires_at"
  );
  params.set("facility_id", `eq.${facilityId}`);
  params.set("scope", `eq.${scope}`);
  params.set("idempotency_key", `eq.${idempotencyKey}`);
  params.set("limit", "1");
  const rows = await supabaseRequest(
    env,
    `shuttle_idempotency_keys?${params.toString()}`
  );
  return Array.isArray(rows) ? rows[0] || null : null;
}
__name(fetchIdempotencyRecord, "fetchIdempotencyRecord");
async function updateIdempotencyRecord(env, facilityId, scope, idempotencyKey, changes) {
  const params = new URLSearchParams();
  params.set("facility_id", `eq.${facilityId}`);
  params.set("scope", `eq.${scope}`);
  params.set("idempotency_key", `eq.${idempotencyKey}`);
  await supabaseRequest(
    env,
    `shuttle_idempotency_keys?${params.toString()}`,
    {
      method: "PATCH",
      body: changes,
      prefer: "return=minimal"
    }
  );
}
__name(updateIdempotencyRecord, "updateIdempotencyRecord");
function resolveIdempotencyRecord(record, requestHash, corsOrigin, requestId) {
  if (record.request_hash !== requestHash) {
    throw new AppError(
      409,
      "IDEMPOTENCY_KEY_REUSED",
      "\u540C\u3058\u4E8C\u91CD\u9001\u4FE1\u9632\u6B62\u30AD\u30FC\u304C\u5225\u306E\u5185\u5BB9\u3067\u4F7F\u7528\u3055\u308C\u3066\u3044\u307E\u3059\u3002\u753B\u9762\u3092\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  if (record.processing_status === "completed" && record.response_body && Number.isInteger(record.response_status)) {
    const response = new Response(
      JSON.stringify({
        ...record.response_body,
        requestId
      }),
      {
        status: record.response_status,
        headers: responseHeaders(corsOrigin, requestId)
      }
    );
    response.headers.set("x-idempotent-replay", "true");
    return response;
  }
  if (record.processing_status === "processing") {
    throw new AppError(
      409,
      "REQUEST_IN_PROGRESS",
      "\u540C\u3058\u64CD\u4F5C\u3092\u51E6\u7406\u4E2D\u3067\u3059\u3002\u5C11\u3057\u5F85\u3063\u3066\u753B\u9762\u3092\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  throw new AppError(
    409,
    "PREVIOUS_REQUEST_FAILED",
    "\u524D\u56DE\u306E\u51E6\u7406\u306F\u5B8C\u4E86\u3057\u3066\u3044\u307E\u305B\u3093\u3002\u753B\u9762\u3092\u66F4\u65B0\u3057\u3066\u304B\u3089\u518D\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002"
  );
}
__name(resolveIdempotencyRecord, "resolveIdempotencyRecord");
function stableJson(value) {
  return JSON.stringify(canonicalizeJson(value));
}
__name(stableJson, "stableJson");
function canonicalizeJson(value) {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJson);
  }
  if (value && typeof value === "object") {
    const output = {};
    for (const key of Object.keys(value).sort()) {
      output[key] = canonicalizeJson(value[key]);
    }
    return output;
  }
  return value;
}
__name(canonicalizeJson, "canonicalizeJson");
function publicStaff(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    staffCode: row.staff_code,
    fullName: row.full_name,
    staffRole: row.staff_role,
    phone: row.phone ?? null,
    loginId: row.login_id ?? null,
    isActive: row.is_active,
    lastLoginAt: row.last_login_at ?? null,
    updatedAt: row.updated_at ?? null
  };
}
__name(publicStaff, "publicStaff");
function publicVehicle(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    vehicleCode: row.vehicle_code,
    vehicleName: row.vehicle_name,
    plateNumber: row.plate_number ?? null,
    passengerCapacity: row.passenger_capacity,
    wheelchairCapacity: row.wheelchair_capacity,
    hasLift: row.has_lift,
    vehicleStatus: row.vehicle_status,
    isActive: row.is_active,
    updatedAt: row.updated_at ?? null
  };
}
__name(publicVehicle, "publicVehicle");
function publicRider(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    riderCode: row.rider_code,
    fullName: row.full_name,
    fullNameKana: row.full_name_kana ?? null,
    phone: row.phone ?? null,
    transportSupportLevel: row.transport_support_level,
    usesWheelchair: row.uses_wheelchair,
    requiresHandover: row.requires_handover,
    transportNotes: row.transport_notes ?? null,
    emergencyContactName: row.emergency_contact_name ?? null,
    emergencyContactPhone: row.emergency_contact_phone ?? null,
    isActive: row.is_active,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null
  };
}
__name(publicRider, "publicRider");
function publicGuardian(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    guardianCode: row.guardian_code,
    fullName: row.full_name,
    relationship: row.relationship ?? null,
    phone: row.phone,
    hasLineLink: Boolean(row.line_user_id),
    linkStatus: row.link_status,
    notificationPreferences: row.notification_preferences || {},
    isActive: row.is_active,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null
  };
}
__name(publicGuardian, "publicGuardian");
function publicGuardianLink(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    guardianId: row.guardian_id,
    riderId: row.rider_id,
    isPrimary: row.is_primary,
    canViewSchedule: row.can_view_schedule,
    canRequestChange: row.can_request_change,
    approvedAt: row.approved_at ?? null
  };
}
__name(publicGuardianLink, "publicGuardianLink");
function publicMemberGuardian(row) {
  return {
    id: row.id,
    guardianCode: row.guardian_code,
    fullName: row.full_name,
    relationship: row.relationship ?? null
  };
}
__name(publicMemberGuardian, "publicMemberGuardian");
function publicMemberRider(row, link) {
  if (!row || !link) {
    return null;
  }
  return {
    id: row.id,
    riderCode: row.rider_code,
    fullName: row.full_name,
    isPrimary: Boolean(link.is_primary),
    canViewSchedule: Boolean(link.can_view_schedule),
    canRequestChange: Boolean(link.can_request_change)
  };
}
__name(publicMemberRider, "publicMemberRider");
function publicMemberSchedule(row, rider, locationById) {
  const pickup = locationById.get(row.pickup_location_id);
  const dropoff = locationById.get(row.dropoff_location_id);
  return {
    id: row.id,
    riderId: row.rider_id,
    riderName: rider?.full_name || "\u5229\u7528\u8005",
    serviceType: row.service_type,
    scheduledPickupTime: row.scheduled_pickup_time,
    scheduledDropoffTime: row.scheduled_dropoff_time,
    pickupLocationName: pickup?.location_name || "\u4E57\u8ECA\u5834\u6240",
    dropoffLocationName: dropoff?.location_name || "\u964D\u8ECA\u5834\u6240"
  };
}
__name(publicMemberSchedule, "publicMemberSchedule");
function publicMemberStop(row, rider, run, locationById) {
  const pickup = locationById.get(row.pickup_location_id);
  const dropoff = locationById.get(row.dropoff_location_id);
  return {
    id: row.id,
    riderId: row.rider_id,
    riderName: rider?.full_name || "\u5229\u7528\u8005",
    runCode: run?.run_code || null,
    serviceType: run?.service_type || null,
    runStatus: run?.run_status || null,
    stopStatus: row.stop_status,
    plannedPickupAt: row.planned_pickup_at,
    plannedDropoffAt: row.planned_dropoff_at,
    actualBoardedAt: row.actual_boarded_at ?? null,
    actualArrivedAt: row.actual_arrived_at ?? null,
    actualHandedOverAt: row.actual_handed_over_at ?? null,
    actualCompletedAt: row.actual_completed_at ?? null,
    pickupLocationName: pickup?.location_name || "\u4E57\u8ECA\u5834\u6240",
    dropoffLocationName: dropoff?.location_name || "\u964D\u8ECA\u5834\u6240"
  };
}
__name(publicMemberStop, "publicMemberStop");
function publicMemberChangeRequest(row) {
  return {
    id: row.id,
    riderId: row.rider_id,
    serviceDate: row.service_date,
    requestType: row.request_type,
    requestedChanges: row.requested_changes || {},
    requestStatus: row.request_status,
    reviewedAt: row.reviewed_at ?? null,
    reviewNotes: row.review_notes ?? null,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null
  };
}
__name(publicMemberChangeRequest, "publicMemberChangeRequest");
function publicLocation(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    riderId: row.rider_id ?? null,
    locationType: row.location_type,
    locationName: row.location_name,
    postalCode: row.postal_code ?? null,
    addressLine1: row.address_line1,
    addressLine2: row.address_line2 ?? null,
    latitude: row.latitude === null || row.latitude === void 0 ? null : Number(row.latitude),
    longitude: row.longitude === null || row.longitude === void 0 ? null : Number(row.longitude),
    accessNotes: row.access_notes ?? null,
    isDefaultPickup: row.is_default_pickup,
    isDefaultDropoff: row.is_default_dropoff,
    isActive: row.is_active,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null
  };
}
__name(publicLocation, "publicLocation");
function publicRegularSchedule(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    riderId: row.rider_id,
    dayOfWeek: row.day_of_week,
    serviceType: row.service_type,
    routeGroupCode: row.route_group_code,
    pickupLocationId: row.pickup_location_id,
    dropoffLocationId: row.dropoff_location_id,
    scheduledPickupTime: row.scheduled_pickup_time,
    scheduledDropoffTime: row.scheduled_dropoff_time,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to ?? null,
    notes: row.notes ?? null,
    isActive: row.is_active,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null
  };
}
__name(publicRegularSchedule, "publicRegularSchedule");
function publicRun(row, vehicle, assignments, stops) {
  return {
    id: row.id,
    serviceDate: row.service_date,
    runCode: row.run_code,
    serviceType: row.service_type,
    routeGroupCode: row.route_group_code,
    scheduledStartAt: row.scheduled_start_at,
    scheduledEndAt: row.scheduled_end_at,
    actualStartAt: row.actual_start_at ?? null,
    actualEndAt: row.actual_end_at ?? null,
    runStatus: row.run_status,
    notes: row.notes ?? null,
    version: row.version,
    vehicle: publicVehicle(vehicle),
    assignments,
    stops,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null
  };
}
__name(publicRun, "publicRun");
function publicStop(row, rider, pickupLocation, dropoffLocation) {
  return {
    id: row.id,
    runId: row.run_id,
    riderId: row.rider_id,
    rider: publicRider(rider),
    regularScheduleId: row.regular_schedule_id ?? null,
    stopOrder: row.stop_order,
    pickupLocation: publicLocation(pickupLocation),
    dropoffLocation: publicLocation(dropoffLocation),
    plannedPickupAt: row.planned_pickup_at,
    plannedDropoffAt: row.planned_dropoff_at,
    actualBoardedAt: row.actual_boarded_at ?? null,
    actualArrivedAt: row.actual_arrived_at ?? null,
    actualHandedOverAt: row.actual_handed_over_at ?? null,
    actualCompletedAt: row.actual_completed_at ?? null,
    stopStatus: row.stop_status,
    seatUnits: row.seat_units,
    wheelchairUnits: row.wheelchair_units,
    supportSummary: row.support_summary ?? null,
    handoverNotes: row.handover_notes ?? null,
    version: row.version,
    updatedAt: row.updated_at ?? null
  };
}
__name(publicStop, "publicStop");
function publicChangeRequest(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    riderId: row.rider_id,
    guardianId: row.guardian_id ?? null,
    requestedByStaffId: row.requested_by_staff_id ?? null,
    serviceDate: row.service_date,
    requestType: row.request_type,
    requestedChanges: row.requested_changes || {},
    requestStatus: row.request_status,
    reviewedByStaffId: row.reviewed_by_staff_id ?? null,
    reviewedAt: row.reviewed_at ?? null,
    reviewNotes: row.review_notes ?? null,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null
  };
}
__name(publicChangeRequest, "publicChangeRequest");
async function findFacilityByCode(env, facilityCode) {
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,facility_code,facility_name,environment,timezone,is_active"
  );
  params.set("facility_code", `eq.${facilityCode}`);
  params.set("is_active", "eq.true");
  params.set("limit", "1");
  const rows = await supabaseRequest(
    env,
    `shuttle_facilities?${params.toString()}`
  );
  const facility = Array.isArray(rows) ? rows[0] : null;
  if (!facility) {
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      "\u4E8B\u696D\u6240\u30B3\u30FC\u30C9\u307E\u305F\u306F\u8A8D\u8A3C\u60C5\u5831\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002"
    );
  }
  return facility;
}
__name(findFacilityByCode, "findFacilityByCode");
async function findFacilityById(env, facilityId) {
  const params = new URLSearchParams();
  params.set(
    "select",
    "id,facility_code,facility_name,environment,timezone,is_active"
  );
  params.set("id", `eq.${facilityId}`);
  params.set("is_active", "eq.true");
  params.set("limit", "1");
  const rows = await supabaseRequest(
    env,
    `shuttle_facilities?${params.toString()}`
  );
  const facility = Array.isArray(rows) ? rows[0] : null;
  if (!facility) {
    throw new AppError(
      403,
      "FACILITY_NOT_AVAILABLE",
      "\u3053\u306E\u4E8B\u696D\u6240\u306F\u73FE\u5728\u5229\u7528\u3067\u304D\u307E\u305B\u3093\u3002"
    );
  }
  return facility;
}
__name(findFacilityById, "findFacilityById");
function publicFacility(facility) {
  return {
    id: facility.id,
    facilityCode: facility.facility_code,
    facilityName: facility.facility_name,
    environment: facility.environment,
    timezone: facility.timezone
  };
}
__name(publicFacility, "publicFacility");
function assertFacilityEnvironment(facility, env) {
  const appEnvironment = env.APP_ENVIRONMENT;
  if (!["demo", "production"].includes(appEnvironment)) {
    throw new AppError(
      503,
      "ENVIRONMENT_NOT_CONFIGURED",
      "\u672C\u756A\u30FB\u30C7\u30E2\u533A\u5206\u306E\u8A2D\u5B9A\u304C\u5B8C\u4E86\u3057\u3066\u3044\u307E\u305B\u3093\u3002"
    );
  }
  if (facility.environment !== appEnvironment) {
    throw new AppError(
      403,
      "ENVIRONMENT_MISMATCH",
      "\u672C\u756A\u74B0\u5883\u3068\u30C7\u30E2\u74B0\u5883\u304C\u4E00\u81F4\u3057\u306A\u3044\u305F\u3081\u51E6\u7406\u3092\u505C\u6B62\u3057\u307E\u3057\u305F\u3002"
    );
  }
  if (env.PRODUCTION_GUARD !== "enabled") {
    throw new AppError(
      503,
      "PRODUCTION_GUARD_DISABLED",
      "\u5B89\u5168\u78BA\u8A8D\u8A2D\u5B9A\u304C\u7121\u52B9\u306A\u305F\u3081\u51E6\u7406\u3092\u505C\u6B62\u3057\u307E\u3057\u305F\u3002"
    );
  }
}
__name(assertFacilityEnvironment, "assertFacilityEnvironment");
function assertBaseConfiguration(env, options = {}) {
  const { requireSession: requireSession2 = false } = options;
  let parsedUrl;
  try {
    parsedUrl = new URL(env.SUPABASE_URL);
  } catch {
    parsedUrl = null;
  }
  if (!parsedUrl || parsedUrl.protocol !== "https:" || parsedUrl.username || parsedUrl.password) {
    throw new AppError(
      503,
      "SUPABASE_URL_NOT_CONFIGURED",
      "\u30C7\u30FC\u30BF\u30D9\u30FC\u30B9\u63A5\u7D9A\u5148\u306E\u8A2D\u5B9A\u304C\u5B8C\u4E86\u3057\u3066\u3044\u307E\u305B\u3093\u3002"
    );
  }
  const serverKey = getSupabaseServerKey(env);
  if (!serverKey) {
    throw new AppError(
      503,
      "SUPABASE_KEY_NOT_CONFIGURED",
      "\u30C7\u30FC\u30BF\u30D9\u30FC\u30B9\u8A8D\u8A3C\u306E\u8A2D\u5B9A\u304C\u5B8C\u4E86\u3057\u3066\u3044\u307E\u305B\u3093\u3002"
    );
  }
  if (requireSession2 && (typeof env.SESSION_SECRET !== "string" || env.SESSION_SECRET.length < 32)) {
    throw new AppError(
      503,
      "SESSION_SECRET_NOT_CONFIGURED",
      "\u30BB\u30C3\u30B7\u30E7\u30F3\u4FDD\u8B77\u306E\u8A2D\u5B9A\u304C\u5B8C\u4E86\u3057\u3066\u3044\u307E\u305B\u3093\u3002"
    );
  }
}
__name(assertBaseConfiguration, "assertBaseConfiguration");
async function supabaseRpc(env, functionName, body) {
  if (!/^shuttle_[a-z0-9_]+$/.test(functionName)) {
    throw new AppError(
      500,
      "INVALID_INTERNAL_RPC",
      "\u5185\u90E8\u51E6\u7406\u306E\u6307\u5B9A\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002"
    );
  }
  return await supabaseRequest(env, `rpc/${functionName}`, {
    method: "POST",
    body
  });
}
__name(supabaseRpc, "supabaseRpc");
async function supabaseRequest(env, relativePath, options = {}) {
  assertBaseConfiguration(env);
  const method = options.method || "GET";
  const baseUrl = env.SUPABASE_URL.replace(/\/+$/, "");
  const url = `${baseUrl}/rest/v1/${relativePath}`;
  const serverKey = getSupabaseServerKey(env);
  const headers = new Headers({
    apikey: serverKey,
    accept: "application/json"
  });
  if (!serverKey.startsWith("sb_secret_")) {
    headers.set("authorization", `Bearer ${serverKey}`);
  }
  if (options.body !== void 0) {
    headers.set("content-type", "application/json; charset=utf-8");
  }
  if (options.prefer) {
    headers.set("prefer", options.prefer);
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    UPSTREAM_TIMEOUT_MS
  );
  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: options.body === void 0 ? void 0 : JSON.stringify(options.body),
      signal: controller.signal
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new AppError(
        504,
        "SUPABASE_TIMEOUT",
        "\u30C7\u30FC\u30BF\u30D9\u30FC\u30B9\u306E\u5FDC\u7B54\u306B\u6642\u9593\u304C\u304B\u304B\u3063\u3066\u3044\u307E\u3059\u3002\u5C11\u3057\u5F85\u3063\u3066\u518D\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002"
      );
    }
    throw new AppError(
      502,
      "SUPABASE_UNREACHABLE",
      "\u30C7\u30FC\u30BF\u30D9\u30FC\u30B9\u3078\u63A5\u7D9A\u3067\u304D\u307E\u305B\u3093\u3002\u5C11\u3057\u5F85\u3063\u3066\u518D\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
      String(error?.message || error)
    );
  } finally {
    clearTimeout(timeoutId);
  }
  const text = await response.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }
  if (!response.ok) {
    throw mapSupabaseError(response.status, payload);
  }
  return payload;
}
__name(supabaseRequest, "supabaseRequest");
function getSupabaseServerKey(env) {
  const preferred = env.SUPABASE_SECRET_KEY;
  if (typeof preferred === "string" && preferred.startsWith("sb_secret_") && preferred.length >= 24) {
    return preferred;
  }
  const legacy = env.SUPABASE_SERVICE_ROLE_KEY;
  if (typeof legacy === "string" && legacy.length >= 20) {
    return legacy;
  }
  return null;
}
__name(getSupabaseServerKey, "getSupabaseServerKey");
function mapSupabaseError(status, payload) {
  const databaseCode = payload && typeof payload === "object" ? String(payload.code || "") : "";
  const internalMessage = payload && typeof payload === "object" ? String(payload.message || "") : String(payload || "");
  if (databaseCode === "22023" && internalMessage === "SHUTTLE_CHANGE_DEADLINE_PASSED") {
    return new AppError(400,"CHANGE_DEADLINE_PASSED","変更受付の締切を過ぎています。お急ぎの場合は事業所へ直接ご連絡ください。");
  }
  if (databaseCode === "22023" && internalMessage === "SHUTTLE_CHANGE_SETTINGS_MISSING") {
    return new AppError(503,"FACILITY_SETTINGS_MISSING","事業所の変更受付設定を確認できません。事業所へ直接ご連絡ください。");
  }
  if (status === 409 || databaseCode === "23505" || databaseCode === "23P01") {
    return new AppError(
      409,
      "DUPLICATE_CONFLICT",
      databaseCode === "23P01" ? "\u540C\u3058\u6642\u9593\u5E2F\u306B\u8ECA\u4E21\u30FB\u30B9\u30BF\u30C3\u30D5\u30FB\u5229\u7528\u8005\u306E\u4E88\u5B9A\u304C\u91CD\u8907\u3057\u3066\u3044\u307E\u3059\u3002\u5225\u306E\u6642\u9593\u307E\u305F\u306F\u62C5\u5F53\u3092\u9078\u629E\u3057\u3066\u304F\u3060\u3055\u3044\u3002" : "\u540C\u3058\u5185\u5BB9\u304C\u3059\u3067\u306B\u767B\u9332\u3055\u308C\u3066\u3044\u307E\u3059\u3002\u753B\u9762\u3092\u66F4\u65B0\u3057\u3066\u3054\u78BA\u8A8D\u304F\u3060\u3055\u3044\u3002",
      internalMessage
    );
  }
  if (databaseCode === "42501" || status === 403) {
    return new AppError(
      403,
      "DATABASE_PERMISSION_DENIED",
      "\u3053\u306E\u64CD\u4F5C\u3092\u884C\u3046\u6A29\u9650\u304C\u3042\u308A\u307E\u305B\u3093\u3002",
      internalMessage
    );
  }
  if (databaseCode === "P0002") {
    return new AppError(
      404,
      "DATABASE_RECORD_NOT_FOUND",
      "\u5BFE\u8C61\u30C7\u30FC\u30BF\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002\u753B\u9762\u3092\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
      internalMessage
    );
  }
  if (databaseCode === "23503") {
    return new AppError(
      404,
      "RELATED_RECORD_NOT_FOUND",
      "\u6307\u5B9A\u3057\u305F\u5229\u7528\u8005\u30FB\u5834\u6240\u30FB\u8ECA\u4E21\u30FB\u30B9\u30BF\u30C3\u30D5\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002\u753B\u9762\u3092\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
      internalMessage
    );
  }
  if (databaseCode === "22007") {
    return new AppError(
      400,
      "INVALID_SERVICE_DATE",
      "\u6307\u5B9A\u65E5\u6642\u3092\u53D7\u3051\u4ED8\u3051\u3089\u308C\u307E\u305B\u3093\u3002\u904E\u53BB\u65E5\u30FB\u4F11\u696D\u65E5\u30FB\u6642\u9593\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
      internalMessage
    );
  }
  if (databaseCode === "22023" || databaseCode === "23514" || status === 400) {
    return new AppError(
      400,
      "DATABASE_VALIDATION_FAILED",
      "\u5165\u529B\u5185\u5BB9\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002\u6761\u4EF6\u306B\u5408\u308F\u306A\u3044\u5024\u304C\u542B\u307E\u308C\u3066\u3044\u307E\u3059\u3002",
      internalMessage
    );
  }
  if (status === 401) {
    return new AppError(
      502,
      "SUPABASE_AUTH_FAILED",
      "\u30C7\u30FC\u30BF\u30D9\u30FC\u30B9\u8A8D\u8A3C\u306B\u5931\u6557\u3057\u307E\u3057\u305F\u3002\u7BA1\u7406\u8005\u3078\u9023\u7D61\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
      internalMessage
    );
  }
  return new AppError(
    502,
    "SUPABASE_ERROR",
    "\u30C7\u30FC\u30BF\u30D9\u30FC\u30B9\u51E6\u7406\u306B\u5931\u6557\u3057\u307E\u3057\u305F\u3002\u5C11\u3057\u5F85\u3063\u3066\u518D\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
    internalMessage
  );
}
__name(mapSupabaseError, "mapSupabaseError");
async function verifyLineIdToken(idToken, nonce, channelId) {
  const form = new URLSearchParams({
    id_token: idToken,
    client_id: channelId
  });
  if (nonce) {
    form.set("nonce", nonce);
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    UPSTREAM_TIMEOUT_MS
  );
  let response;
  try {
    response = await fetch(
      "https://api.line.me/oauth2/v2.1/verify",
      {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          accept: "application/json"
        },
        body: form,
        signal: controller.signal
      }
    );
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new AppError(
        504,
        "LINE_AUTH_TIMEOUT",
        "LINE\u8A8D\u8A3C\u306E\u5FDC\u7B54\u306B\u6642\u9593\u304C\u304B\u304B\u3063\u3066\u3044\u307E\u3059\u3002\u518D\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002"
      );
    }
    throw new AppError(
      502,
      "LINE_AUTH_UNREACHABLE",
      "LINE\u8A8D\u8A3C\u3078\u63A5\u7D9A\u3067\u304D\u307E\u305B\u3093\u3002\u5C11\u3057\u5F85\u3063\u3066\u518D\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
      String(error?.message || error)
    );
  } finally {
    clearTimeout(timeoutId);
  }
  let claims = null;
  try {
    claims = await response.json();
  } catch {
    claims = null;
  }
  const nowSeconds = Math.floor(Date.now() / 1e3);
  const valid = response.ok && claims && claims.iss === "https://access.line.me" && String(claims.aud) === channelId && typeof claims.sub === "string" && /^U[a-fA-F0-9]{32}$/.test(claims.sub) && Number.isFinite(claims.exp) && claims.exp > nowSeconds;
  if (!valid) {
    throw new AppError(
      401,
      "INVALID_LINE_ID_TOKEN",
      "LINE\u8A8D\u8A3C\u306E\u6709\u52B9\u671F\u9650\u304C\u5207\u308C\u3066\u3044\u308B\u304B\u3001\u8A8D\u8A3C\u60C5\u5831\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002LINE\u304B\u3089\u958B\u304D\u76F4\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  return claims;
}
__name(verifyLineIdToken, "verifyLineIdToken");
async function issueSessionToken(session, env) {
  const now = Math.floor(Date.now() / 1e3);
  const payload = {
    iss: TOKEN_ISSUER,
    aud: TOKEN_AUDIENCE,
    sub: session.subject,
    facility_id: session.facilityId,
    actor_type: session.actorType,
    actor_id: session.actorId,
    role: session.role,
    iat: now,
    exp: now + getTokenTtlSeconds(env),
    jti: crypto.randomUUID()
  };
  const header = {
    alg: "HS256",
    typ: "JWT"
  };
  const headerPart = base64UrlEncodeText(JSON.stringify(header));
  const payloadPart = base64UrlEncodeText(JSON.stringify(payload));
  const signingInput = `${headerPart}.${payloadPart}`;
  const signature = await hmacSign(
    env.SESSION_SECRET,
    encoder.encode(signingInput)
  );
  const token = `${signingInput}.${base64UrlEncodeBytes(signature)}`;
  if (payload.actor_type === "staff" && isUuid(payload.actor_id)) {
    await registerStaffSession(env, payload);
  }
  return token;
}
__name(issueSessionToken, "issueSessionToken");
async function requireSession(request, env, allowedRoles) {
  assertBaseConfiguration(env, { requireSession: true });
  const authorization = request.headers.get("authorization") || "";
  const match = authorization.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/);
  if (!match) {
    throw new AppError(
      401,
      "AUTHENTICATION_REQUIRED",
      "\u30ED\u30B0\u30A4\u30F3\u304C\u5FC5\u8981\u3067\u3059\u3002\u3082\u3046\u4E00\u5EA6\u30ED\u30B0\u30A4\u30F3\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  const token = match[1];
  const [headerPart, payloadPart, signaturePart] = token.split(".");
  let header;
  let payload;
  let signature;
  try {
    header = JSON.parse(base64UrlDecodeText(headerPart));
    payload = JSON.parse(base64UrlDecodeText(payloadPart));
    signature = base64UrlDecodeBytes(signaturePart);
  } catch {
    throw new AppError(
      401,
      "INVALID_SESSION",
      "\u30ED\u30B0\u30A4\u30F3\u60C5\u5831\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002\u3082\u3046\u4E00\u5EA6\u30ED\u30B0\u30A4\u30F3\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  if (header?.alg !== "HS256" || header?.typ !== "JWT" || payload?.iss !== TOKEN_ISSUER || payload?.aud !== TOKEN_AUDIENCE) {
    throw new AppError(
      401,
      "INVALID_SESSION",
      "\u30ED\u30B0\u30A4\u30F3\u60C5\u5831\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002\u3082\u3046\u4E00\u5EA6\u30ED\u30B0\u30A4\u30F3\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  const key = await importHmacKey(env.SESSION_SECRET, ["verify"]);
  const verified = await crypto.subtle.verify(
    "HMAC",
    key,
    signature,
    encoder.encode(`${headerPart}.${payloadPart}`)
  );
  const now = Math.floor(Date.now() / 1e3);
  if (!verified || !Number.isFinite(payload.iat) || !Number.isFinite(payload.exp) || payload.iat > now + 60 || payload.exp <= now || payload.exp - payload.iat > MAX_TOKEN_TTL_SECONDS || !isUuid(payload.facility_id) || !["staff", "guardian"].includes(payload.actor_type) || payload.actor_id !== null && !isUuid(payload.actor_id) || typeof payload.sub !== "string" || !isUuid(payload.jti)) {
    throw new AppError(
      401,
      "SESSION_EXPIRED",
      "\u30ED\u30B0\u30A4\u30F3\u306E\u6709\u52B9\u671F\u9650\u304C\u5207\u308C\u307E\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u30ED\u30B0\u30A4\u30F3\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  // Revalidate tenant and current authority on every authenticated route.
  const currentFacility = await findFacilityById(env, payload.facility_id);
  assertFacilityEnvironment(currentFacility, env);
  if (payload.actor_type === "guardian") {
    if (payload.role !== "guardian" || !isUuid(payload.actor_id) || payload.sub !== `guardian:${payload.actor_id}`) {
      throw new AppError(401, "INVALID_SESSION", "家族認証が無効です。");
    }
    const gp = new URLSearchParams({select:"id",id:`eq.${payload.actor_id}`,facility_id:`eq.${payload.facility_id}`,is_active:"eq.true",link_status:"eq.approved",limit:"1"});
    if (currentFacility.environment === "production") gp.set("line_user_id","not.is.null");
    const current = await supabaseRequest(env, `shuttle_guardians?${gp}`);
    if (!Array.isArray(current) || !current[0]) throw new AppError(401,"MEMBER_LINK_NOT_APPROVED","家族の連携承認が無効です。");
  } else if (isUuid(payload.actor_id)) {
    if (payload.sub !== `staff:${payload.actor_id}` || payload.role === "guardian") throw new AppError(401,"INVALID_SESSION","スタッフ認証が無効です。");
    await assertCurrentStaffSession(env, payload);
  } else if (payload.role !== "admin" || payload.sub !== `facility:${payload.facility_id}:admin-code`) {
    throw new AppError(401,"INVALID_SESSION","管理者認証が無効です。");
  }
  // Existing logout audit records revoke non-staff-ID tokens until expiry.
  if (payload.actor_type === "guardian" || payload.actor_id === null) {
    const lp = new URLSearchParams({select:"id",facility_id:`eq.${payload.facility_id}`,entity_type:"eq.session",entity_id:`eq.${payload.jti}`,action:"eq.logout",limit:"1"});
    const revoked = await supabaseRequest(env, `shuttle_audit_logs?${lp}`);
    if (Array.isArray(revoked) && revoked.length) throw new AppError(401,"SESSION_REVOKED","ログイン情報は無効です。");
  }
  if (!allowedRoles.includes(payload.role)) {
    throw new AppError(
      403,
      "ROLE_NOT_ALLOWED",
      "\u3053\u306E\u64CD\u4F5C\u3092\u884C\u3046\u6A29\u9650\u304C\u3042\u308A\u307E\u305B\u3093\u3002"
    );
  }
  return {
    subject: payload.sub,
    facilityId: payload.facility_id,
    actorType: payload.actor_type,
    actorId: payload.actor_id || null,
    role: payload.role,
    displayName: "",
    jti: payload.jti
  };
}
__name(requireSession, "requireSession");
async function registerStaffSession(env, payload) {
  await supabaseRequest(env, "shuttle_staff_sessions", {
    method: "POST",
    body: {
      id: payload.jti,
      facility_id: payload.facility_id,
      staff_id: payload.actor_id,
      role: payload.role,
      issued_at: new Date(payload.iat * 1e3).toISOString(),
      expires_at: new Date(payload.exp * 1e3).toISOString()
    },
    prefer: "return=minimal"
  });
}
__name(registerStaffSession, "registerStaffSession");
async function revokeStaffSession(env, facilityId, staffId, jti, reason) {
  const params = new URLSearchParams();
  params.set("id", `eq.${jti}`);
  params.set("facility_id", `eq.${facilityId}`);
  params.set("staff_id", `eq.${staffId}`);
  params.set("revoked_at", "is.null");
  await supabaseRequest(
    env,
    `shuttle_staff_sessions?${params.toString()}`,
    {
      method: "PATCH",
      body: {
        revoked_at: (/* @__PURE__ */ new Date()).toISOString(),
        revoked_reason: reason
      },
      prefer: "return=minimal"
    }
  );
}
__name(revokeStaffSession, "revokeStaffSession");
async function revokeStaffSessionsForAuthorityChange(env, facilityId, staffId) {
  const params = new URLSearchParams();
  params.set("facility_id", `eq.${facilityId}`);
  params.set("staff_id", `eq.${staffId}`);
  params.set("revoked_at", "is.null");
  await supabaseRequest(
    env,
    `shuttle_staff_sessions?${params.toString()}`,
    {
      method: "PATCH",
      body: {
        revoked_at: (/* @__PURE__ */ new Date()).toISOString(),
        revoked_reason: "staff_authority_changed"
      },
      prefer: "return=minimal"
    }
  );
}
__name(revokeStaffSessionsForAuthorityChange, "revokeStaffSessionsForAuthorityChange");
async function assertCurrentStaffSession(env, payload) {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const sessionParams = new URLSearchParams();
  sessionParams.set("select", "id,role,expires_at,revoked_at");
  sessionParams.set("id", `eq.${payload.jti}`);
  sessionParams.set("facility_id", `eq.${payload.facility_id}`);
  sessionParams.set("staff_id", `eq.${payload.actor_id}`);
  sessionParams.set("revoked_at", "is.null");
  sessionParams.set("expires_at", `gt.${nowIso}`);
  sessionParams.set("limit", "1");
  const staffParams = new URLSearchParams();
  staffParams.set("select", "id,staff_role,is_active");
  staffParams.set("id", `eq.${payload.actor_id}`);
  staffParams.set("facility_id", `eq.${payload.facility_id}`);
  staffParams.set("is_active", "eq.true");
  staffParams.set("limit", "1");
  const [sessionRows, staffRows] = await Promise.all([
    supabaseRequest(
      env,
      `shuttle_staff_sessions?${sessionParams.toString()}`
    ),
    supabaseRequest(
      env,
      `shuttle_staff?${staffParams.toString()}`
    )
  ]);
  const serverSession = Array.isArray(sessionRows) ? sessionRows[0] : null;
  const staff = Array.isArray(staffRows) ? staffRows[0] : null;
  if (!serverSession) {
    throw new AppError(
      401,
      "SESSION_REVOKED",
      "\u30ED\u30B0\u30A4\u30F3\u60C5\u5831\u306F\u7121\u52B9\u306B\u306A\u308A\u307E\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u30ED\u30B0\u30A4\u30F3\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  if (!staff || serverSession.role !== payload.role || staff.staff_role !== payload.role) {
    await revokeStaffSession(
      env,
      payload.facility_id,
      payload.actor_id,
      payload.jti,
      "staff_authority_changed"
    );
    throw new AppError(
      401,
      "STAFF_AUTHORITY_CHANGED",
      "\u30B9\u30BF\u30C3\u30D5\u6A29\u9650\u304C\u5909\u66F4\u3055\u308C\u307E\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u30ED\u30B0\u30A4\u30F3\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
}
__name(assertCurrentStaffSession, "assertCurrentStaffSession");
async function writeAuditLog(env, entry) {
  const ip = entry.request.headers.get("cf-connecting-ip") || "";
  const ipHash = ip ? await shortHmac(env.SESSION_SECRET, `ip:${ip}`) : null;
  const userAgentSummary = sanitizeUserAgent(
    entry.request.headers.get("user-agent") || ""
  );
  await supabaseRequest(env, "shuttle_audit_logs", {
    method: "POST",
    body: {
      facility_id: entry.facilityId,
      actor_type: entry.actorType,
      actor_id: entry.actorId,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId,
      request_id: entry.requestId,
      old_data: entry.oldData ?? null,
      new_data: entry.newData ?? null,
      ip_hash: ipHash,
      user_agent_summary: userAgentSummary || null
    },
    prefer: "return=minimal"
  });
}
__name(writeAuditLog, "writeAuditLog");
async function enforceRateLimit(request, env, scope, session = null) {
  const authScopes = new Set(["admin-login","staff-login","member-login","member-demo-login","member-link-request"]);
  const isAuth = authScopes.has(scope);
  const binding = isAuth ? env.AUTH_RATE_LIMITER : env.RATE_LIMITER;
  if (typeof binding?.limit !== "function" || typeof env.SESSION_SECRET !== "string" || env.SESSION_SECRET.length < 24) {
    throw new AppError(503,"RATE_LIMITER_REQUIRED","認証保護設定が完了していません。");
  }
  const ip = request.headers.get("cf-connecting-ip");
  const actor = isAuth ? ip : (session?.subject || ip);
  if (!actor) throw new AppError(503,"RATE_LIMIT_IDENTITY_MISSING","接続元を確認できません。再度お試しください。");
  const key = await shortHmac(env.SESSION_SECRET, "SHUTTLE:R1C:" + (isAuth ? "auth-all" : scope) + ":" + actor);
  let result;
  try { result = await binding.limit({key}); }
  catch { throw new AppError(503,"RATE_LIMITER_UNAVAILABLE","認証保護サービスを確認できません。時間をおいてお試しください。"); }
  if (typeof result?.success !== "boolean") throw new AppError(503,"RATE_LIMITER_UNAVAILABLE","認証保護サービスを確認できません。");
  if (!result.success) throw new AppError(429,"RATE_LIMITED","操作回数が多いため一時的に制限しています。少し時間をおいて再度お試しください。");
}
__name(enforceRateLimit, "enforceRateLimit");
async function verifyPbkdf2Pin(pin, storedHash, sessionSecret) {
  const parts = storedHash.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256" || !/^[0-9]+$/.test(parts[1])) {
    return false;
  }
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1e5 || iterations > PIN_PBKDF2_ITERATIONS) {
    return false;
  }
  let salt;
  let expectedHash;
  try {
    salt = base64UrlDecodeBytes(parts[2]);
    expectedHash = base64UrlDecodeBytes(parts[3]);
  } catch {
    return false;
  }
  if (salt.byteLength < 16 || expectedHash.byteLength !== 32) {
    return false;
  }
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    pinSecretMaterial(pin, sessionSecret),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const actualBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations
    },
    keyMaterial,
    256
  );
  return constantTimeBytesEqual(
    new Uint8Array(actualBits),
    expectedHash
  );
}
__name(verifyPbkdf2Pin, "verifyPbkdf2Pin");
async function hashPbkdf2Pin(pin, sessionSecret) {
  const iterations = PIN_PBKDF2_ITERATIONS;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    pinSecretMaterial(pin, sessionSecret),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations
    },
    keyMaterial,
    256
  );
  return [
    "pbkdf2-sha256",
    String(iterations),
    base64UrlEncodeBytes(salt),
    base64UrlEncodeBytes(new Uint8Array(bits))
  ].join("$");
}
__name(hashPbkdf2Pin, "hashPbkdf2Pin");
function pinSecretMaterial(pin, sessionSecret) {
  if (typeof sessionSecret !== "string" || sessionSecret.length < 32) {
    throw new AppError(
      503,
      "SESSION_SECRET_NOT_CONFIGURED",
      "\u30BB\u30C3\u30B7\u30E7\u30F3\u79D8\u5BC6\u60C5\u5831\u304C\u8A2D\u5B9A\u3055\u308C\u3066\u3044\u307E\u305B\u3093\u3002"
    );
  }
  return encoder.encode(`${pin}\0${sessionSecret}`);
}
__name(pinSecretMaterial, "pinSecretMaterial");
async function constantTimeTextEqual(left, right) {
  const [leftHash, rightHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(left)),
    crypto.subtle.digest("SHA-256", encoder.encode(right))
  ]);
  return constantTimeBytesEqual(
    new Uint8Array(leftHash),
    new Uint8Array(rightHash)
  );
}
__name(constantTimeTextEqual, "constantTimeTextEqual");
function constantTimeBytesEqual(left, right) {
  if (left.byteLength !== right.byteLength) {
    return false;
  }
  let difference = 0;
  for (let index = 0; index < left.byteLength; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}
__name(constantTimeBytesEqual, "constantTimeBytesEqual");
async function importHmacKey(secret, usages) {
  return await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256"
    },
    false,
    usages
  );
}
__name(importHmacKey, "importHmacKey");
async function hmacSign(secret, data) {
  const key = await importHmacKey(secret, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, data);
  return new Uint8Array(signature);
}
__name(hmacSign, "hmacSign");
async function shortHmac(secret, value) {
  const bytes = await hmacSign(secret, encoder.encode(value));
  return Array.from(bytes.slice(0, 16)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
__name(shortHmac, "shortHmac");
function base64UrlEncodeText(text) {
  return base64UrlEncodeBytes(encoder.encode(text));
}
__name(base64UrlEncodeText, "base64UrlEncodeText");
function base64UrlEncodeBytes(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    const chunk = bytes.subarray(offset, offset + 8192);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
__name(base64UrlEncodeBytes, "base64UrlEncodeBytes");
function base64UrlDecodeBytes(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error("invalid_base64url");
  }
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(
    value.replace(/-/g, "+").replace(/_/g, "/") + padding
  );
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}
__name(base64UrlDecodeBytes, "base64UrlDecodeBytes");
function base64UrlDecodeText(value) {
  return decoder.decode(base64UrlDecodeBytes(value));
}
__name(base64UrlDecodeText, "base64UrlDecodeText");
function getTokenTtlSeconds(env) {
  const configured = Number(env.SESSION_TTL_SECONDS);
  if (Number.isInteger(configured) && configured >= MIN_TOKEN_TTL_SECONDS && configured <= MAX_TOKEN_TTL_SECONDS) {
    return configured;
  }
  return DEFAULT_TOKEN_TTL_SECONDS;
}
__name(getTokenTtlSeconds, "getTokenTtlSeconds");
async function readJsonObject(request, options = {}) {
  const { allowEmpty = false } = options;
  const contentLength = Number(
    request.headers.get("content-length") || "0"
  );
  if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BYTES) {
    throw new AppError(
      413,
      "REQUEST_TOO_LARGE",
      "\u9001\u4FE1\u5185\u5BB9\u304C\u5927\u304D\u3059\u304E\u307E\u3059\u3002\u5165\u529B\u5185\u5BB9\u3092\u6E1B\u3089\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  const contentType = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new AppError(
      415,
      "JSON_REQUIRED",
      "\u9001\u4FE1\u5F62\u5F0F\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002\u753B\u9762\u3092\u518D\u8AAD\u307F\u8FBC\u307F\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  const text = await request.text();
  if (!text.trim()) {
    if (allowEmpty) {
      return {};
    }
    throw new AppError(
      400,
      "EMPTY_REQUEST",
      "\u5165\u529B\u5185\u5BB9\u304C\u3042\u308A\u307E\u305B\u3093\u3002"
    );
  }
  if (encoder.encode(text).byteLength > MAX_JSON_BYTES) {
    throw new AppError(
      413,
      "REQUEST_TOO_LARGE",
      "\u9001\u4FE1\u5185\u5BB9\u304C\u5927\u304D\u3059\u304E\u307E\u3059\u3002\u5165\u529B\u5185\u5BB9\u3092\u6E1B\u3089\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new AppError(
      400,
      "INVALID_JSON",
      "\u9001\u4FE1\u5185\u5BB9\u3092\u8AAD\u307F\u53D6\u308C\u307E\u305B\u3093\u3002\u753B\u9762\u3092\u518D\u8AAD\u307F\u8FBC\u307F\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError(
      400,
      "JSON_OBJECT_REQUIRED",
      "\u5165\u529B\u5185\u5BB9\u306E\u5F62\u5F0F\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002"
    );
  }
  return body;
}
__name(readJsonObject, "readJsonObject");
function requireFacilityCode(value) {
  const code = requireString(value, "\u4E8B\u696D\u6240\u30B3\u30FC\u30C9", 3, 64);
  if (!/^[a-z0-9][a-z0-9_-]{2,63}$/.test(code)) {
    throw new AppError(
      400,
      "INVALID_FACILITY_CODE",
      "\u4E8B\u696D\u6240\u30B3\u30FC\u30C9\u306E\u5F62\u5F0F\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002"
    );
  }
  return code;
}
__name(requireFacilityCode, "requireFacilityCode");
function requireString(value, label, minLength, maxLength) {
  if (typeof value !== "string") {
    throw new AppError(
      400,
      "REQUIRED_FIELD",
      `${label}\u3092\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002`
    );
  }
  const normalized = value.trim();
  if (normalized.length < minLength || normalized.length > maxLength) {
    throw new AppError(
      400,
      "INVALID_FIELD_LENGTH",
      `${label}\u306E\u6587\u5B57\u6570\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002`
    );
  }
  return normalized;
}
__name(requireString, "requireString");
function optionalString(value, label, minLength, maxLength) {
  if (value === void 0 || value === null || value === "") {
    return null;
  }
  return requireString(value, label, minLength, maxLength);
}
__name(optionalString, "optionalString");
function requireCode(value, label, maxLength = 64) {
  const code = requireString(value, label, 1, maxLength);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(code)) {
    throw new AppError(
      400,
      "INVALID_CODE",
      `${label}\u306F\u534A\u89D2\u82F1\u6570\u5B57\u30FB\u30CF\u30A4\u30D5\u30F3\u30FB\u30A2\u30F3\u30C0\u30FC\u30D0\u30FC\u3067\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002`
    );
  }
  return code;
}
__name(requireCode, "requireCode");
function optionalLoginId(value) {
  const loginId = optionalString(value, "\u30ED\u30B0\u30A4\u30F3ID", 3, 100);
  if (loginId && !/^[A-Za-z0-9._@-]{3,100}$/.test(loginId)) {
    throw new AppError(
      400,
      "INVALID_LOGIN_ID",
      "\u30ED\u30B0\u30A4\u30F3ID\u306F\u534A\u89D2\u82F1\u6570\u5B57\u3068\u8A18\u53F7\uFF08._@-\uFF09\u3067\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  return loginId;
}
__name(optionalLoginId, "optionalLoginId");
function optionalPin(value) {
  if (value === void 0 || value === null || value === "") {
    return null;
  }
  const pin = requireString(value, "\u6697\u8A3C\u756A\u53F7", 4, 12);
  if (!/^[0-9]{4,12}$/.test(pin)) {
    throw new AppError(
      400,
      "INVALID_PIN",
      "\u6697\u8A3C\u756A\u53F7\u306F4\uFF5E12\u6841\u306E\u534A\u89D2\u6570\u5B57\u3067\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  return pin;
}
__name(optionalPin, "optionalPin");
function requireUuid(value, label) {
  if (!isUuid(value)) {
    throw new AppError(
      400,
      "INVALID_UUID",
      `${label}\u306E\u5F62\u5F0F\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002`
    );
  }
  return value.toLowerCase();
}
__name(requireUuid, "requireUuid");
function optionalUuid(value, label) {
  if (value === void 0 || value === null || value === "") {
    return null;
  }
  return requireUuid(value, label);
}
__name(optionalUuid, "optionalUuid");
function requireBoolean(value, label) {
  if (typeof value !== "boolean") {
    throw new AppError(
      400,
      "INVALID_BOOLEAN",
      `${label}\u306E\u6307\u5B9A\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002`
    );
  }
  return value;
}
__name(requireBoolean, "requireBoolean");
function optionalBoolean(value, defaultValue, label) {
  if (value === void 0 || value === null) {
    return defaultValue;
  }
  return requireBoolean(value, label);
}
__name(optionalBoolean, "optionalBoolean");
function requireInteger(value, label, minimum, maximum) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < minimum || number > maximum) {
    throw new AppError(
      400,
      "INVALID_INTEGER",
      `${label}\u306E\u6570\u5024\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002`
    );
  }
  return number;
}
__name(requireInteger, "requireInteger");
function optionalNumber(value, label, minimum, maximum) {
  if (value === void 0 || value === null || value === "") {
    return null;
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number < minimum || number > maximum) {
    throw new AppError(
      400,
      "INVALID_NUMBER",
      `${label}\u306E\u6570\u5024\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002`
    );
  }
  return number;
}
__name(optionalNumber, "optionalNumber");
function requireEnum(value, label, allowedValues) {
  if (typeof value !== "string" || !allowedValues.includes(value)) {
    throw new AppError(
      400,
      "INVALID_ENUM",
      `${label}\u306E\u9078\u629E\u5185\u5BB9\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002`
    );
  }
  return value;
}
__name(requireEnum, "requireEnum");
function optionalEnum(value, label, allowedValues, defaultValue = null) {
  if (value === void 0 || value === null || value === "") {
    return defaultValue;
  }
  return requireEnum(value, label, allowedValues);
}
__name(optionalEnum, "optionalEnum");
function requireDate(value, label) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new AppError(
      400,
      "INVALID_DATE",
      `${label}\u3092YYYY-MM-DD\u5F62\u5F0F\u3067\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002`
    );
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new AppError(
      400,
      "INVALID_DATE",
      `${label}\u306B\u5B58\u5728\u3057\u306A\u3044\u65E5\u4ED8\u304C\u6307\u5B9A\u3055\u308C\u3066\u3044\u307E\u3059\u3002`
    );
  }
  return value;
}
__name(requireDate, "requireDate");
function optionalDate(value, label) {
  if (value === void 0 || value === null || value === "") {
    return null;
  }
  return requireDate(value, label);
}
__name(optionalDate, "optionalDate");
function assertNotPastJstDate(value, message) {
  if (value < jstDateString(/* @__PURE__ */ new Date())) {
    throw new AppError(
      400,
      "PAST_SERVICE_DATE",
      message
    );
  }
}
__name(assertNotPastJstDate, "assertNotPastJstDate");
function requireTime(value, label) {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)) {
    throw new AppError(
      400,
      "INVALID_TIME",
      `${label}\u3092\u6642\u523B\u5F62\u5F0F\u3067\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002`
    );
  }
  return value.length === 5 ? `${value}:00` : value;
}
__name(requireTime, "requireTime");
function requireIsoTimestamp(value, label) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    throw new AppError(
      400,
      "INVALID_TIMESTAMP",
      `${label}\u306E\u65E5\u6642\u5F62\u5F0F\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002`
    );
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new AppError(
      400,
      "INVALID_TIMESTAMP",
      `${label}\u306E\u65E5\u6642\u5F62\u5F0F\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002`
    );
  }
  return value;
}
__name(requireIsoTimestamp, "requireIsoTimestamp");
function optionalIsoTimestamp(value, label) {
  if (value === void 0 || value === null || value === "") {
    return null;
  }
  return requireIsoTimestamp(value, label);
}
__name(optionalIsoTimestamp, "optionalIsoTimestamp");
function requirePhone(value, label) {
  if (typeof value !== "string") {
    throw new AppError(
      400,
      "PHONE_REQUIRED",
      `${label}\u3092\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002`
    );
  }
  const phone = value.trim();
  if (!normalizeJapanesePhone(phone)) {
    throw new AppError(
      400,
      "INVALID_PHONE",
      `${label}\u306F\u65E5\u672C\u56FD\u5185\u306E\u96FB\u8A71\u756A\u53F7\u3067\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002`
    );
  }
  return phone;
}
__name(requirePhone, "requirePhone");
function optionalPhone(value, label) {
  if (value === void 0 || value === null || value === "") {
    return null;
  }
  return requirePhone(value, label);
}
__name(optionalPhone, "optionalPhone");
function normalizeJapanesePhone(value) {
  if (typeof value !== "string") {
    return null;
  }
  const halfWidth = value.replace(
    /[０-９]/g,
    (digit) => String.fromCharCode(digit.charCodeAt(0) - 65248)
  );
  let digits = halfWidth.replace(/[^0-9]/g, "");
  if (digits.startsWith("0081") && digits.length >= 13) {
    digits = `0${digits.slice(4)}`;
  } else if (digits.startsWith("81") && digits.length >= 11) {
    digits = `0${digits.slice(2)}`;
  }
  return /^0[0-9]{9,10}$/.test(digits) ? digits : null;
}
__name(normalizeJapanesePhone, "normalizeJapanesePhone");
function requirePlainObject(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(
      400,
      "INVALID_OBJECT",
      `${label}\u306E\u5F62\u5F0F\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002`
    );
  }
  return value;
}
__name(requirePlainObject, "requirePlainObject");
function requireOptionalPlainObject(value, label) {
  if (value === void 0 || value === null) {
    return {};
  }
  return requirePlainObject(value, label);
}
__name(requireOptionalPlainObject, "requireOptionalPlainObject");
function validateRequestedChanges(requestType, value, label) {
  const input = requirePlainObject(value, label);
  const allowedByType = {
    absence: ["reason", "direction", "note"],
    time_change: [
      "requestedPickupTime",
      "requestedDropoffTime",
      "note"
    ],
    location_change: [
      "pickupLocationId",
      "dropoffLocationId",
      "note"
    ],
    one_way: ["direction", "note"],
    temporary_use: [
      "serviceType",
      "pickupLocationId",
      "dropoffLocationId",
      "requestedPickupTime",
      "requestedDropoffTime",
      "note"
    ],
    other: ["note"]
  };
  const allowed = allowedByType[requestType] || [];
  const output = {};
  for (const [key, rawValue] of Object.entries(input)) {
    if (!allowed.includes(key)) {
      throw new AppError(
        400,
        "INVALID_CHANGE_FIELD",
        "\u5909\u66F4\u5185\u5BB9\u306B\u5BFE\u5FDC\u3057\u3066\u3044\u306A\u3044\u9805\u76EE\u304C\u542B\u307E\u308C\u3066\u3044\u307E\u3059\u3002"
      );
    }
    if (["pickupLocationId", "dropoffLocationId"].includes(key)) {
      output[key] = requireUuid(rawValue, "\u4E57\u964D\u5834\u6240ID");
    } else if (["requestedPickupTime", "requestedDropoffTime"].includes(key)) {
      output[key] = requireTime(rawValue, "\u5E0C\u671B\u6642\u523B");
    } else if (key === "direction") {
      output[key] = requireEnum(
        rawValue,
        "\u5BFE\u8C61\u4FBF",
        ["pickup", "dropoff", "both"]
      );
    } else if (key === "serviceType") {
      output[key] = requireEnum(
        rawValue,
        "\u9001\u8FCE\u533A\u5206",
        ["pickup", "dropoff", "transfer"]
      );
    } else {
      output[key] = requireString(rawValue, "\u5909\u66F4\u7406\u7531\u30FB\u5099\u8003", 1, 1e3);
    }
  }
  if (Object.keys(output).length === 0) {
    throw new AppError(
      400,
      "CHANGE_DETAILS_REQUIRED",
      "\u5909\u66F4\u5185\u5BB9\u3092\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  return output;
}
__name(validateRequestedChanges, "validateRequestedChanges");
function optionalSearchQuery(value) {
  if (value === void 0 || value === null || value.trim() === "") {
    return null;
  }
  const query = requireString(value, "\u691C\u7D22\u6587\u5B57", 1, 50);
  if (!/^[\p{L}\p{N}\sー々・._@+\-]+$/u.test(query)) {
    throw new AppError(
      400,
      "INVALID_SEARCH_QUERY",
      "\u691C\u7D22\u6587\u5B57\u306B\u4F7F\u7528\u3067\u304D\u306A\u3044\u8A18\u53F7\u304C\u542B\u307E\u308C\u3066\u3044\u307E\u3059\u3002"
    );
  }
  return query;
}
__name(optionalSearchQuery, "optionalSearchQuery");
function escapePostgrestSearch(value) {
  return value.replace(/\\/g, "\\\\").replace(/_/g, "\\_");
}
__name(escapePostgrestSearch, "escapePostgrestSearch");
function getQueryLimit(request, defaultValue, maximum) {
  const raw = new URL(request.url).searchParams.get("limit");
  if (raw === null || raw === "") {
    return defaultValue;
  }
  return requireInteger(raw, "\u8868\u793A\u4EF6\u6570", 1, maximum);
}
__name(getQueryLimit, "getQueryLimit");
function requireIdempotencyKey(request, body = {}) {
  const headerValue = request.headers.get("idempotency-key");
  const bodyValue = body.idempotencyKey;
  if (headerValue && bodyValue && headerValue.trim() !== String(bodyValue).trim()) {
    throw new AppError(
      400,
      "IDEMPOTENCY_KEY_MISMATCH",
      "\u4E8C\u91CD\u9001\u4FE1\u9632\u6B62\u30AD\u30FC\u304C\u4E00\u81F4\u3057\u307E\u305B\u3093\u3002\u753B\u9762\u3092\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
  const key = requireString(
    headerValue || bodyValue,
    "\u4E8C\u91CD\u9001\u4FE1\u9632\u6B62\u30AD\u30FC",
    8,
    200
  );
  if (!/^[A-Za-z0-9._:-]{8,200}$/.test(key)) {
    throw new AppError(
      400,
      "INVALID_IDEMPOTENCY_KEY",
      "\u4E8C\u91CD\u9001\u4FE1\u9632\u6B62\u30AD\u30FC\u306E\u5F62\u5F0F\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002"
    );
  }
  return key;
}
__name(requireIdempotencyKey, "requireIdempotencyKey");
function requireStaffActor(session) {
  if (session.actorType !== "staff" || !isUuid(session.actorId)) {
    throw new AppError(
      403,
      "STAFF_LOGIN_REQUIRED",
      "\u3053\u306E\u64CD\u4F5C\u306B\u306F\u30B9\u30BF\u30C3\u30D5ID\u3067\u306E\u30ED\u30B0\u30A4\u30F3\u304C\u5FC5\u8981\u3067\u3059\u3002"
    );
  }
  return session.actorId;
}
__name(requireStaffActor, "requireStaffActor");
function assertHasChanges(changes) {
  if (!changes || Object.keys(changes).length === 0) {
    throw new AppError(
      400,
      "NO_CHANGES",
      "\u5909\u66F4\u3059\u308B\u5185\u5BB9\u3092\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    );
  }
}
__name(assertHasChanges, "assertHasChanges");
function staleUpdateError() {
  return new AppError(
    409,
    "STALE_UPDATE",
    "\u307B\u304B\u306E\u753B\u9762\u3067\u5148\u306B\u66F4\u65B0\u3055\u308C\u3066\u3044\u307E\u3059\u3002\u753B\u9762\u3092\u66F4\u65B0\u3057\u3066\u304B\u3089\u3082\u3046\u4E00\u5EA6\u64CD\u4F5C\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
  );
}
__name(staleUpdateError, "staleUpdateError");
function jstDateString(date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}
__name(jstDateString, "jstDateString");
function isUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
__name(isUuid, "isUuid");
function sanitizeUserAgent(value) {
  return value.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
}
__name(sanitizeUserAgent, "sanitizeUserAgent");
function normalizePath(pathname) {
  if (pathname === "/") {
    return "/";
  }
  return pathname.replace(/\/{2,}/g, "/").replace(/\/+$/g, "");
}
__name(normalizePath, "normalizePath");
function parseAllowedOrigins(value) {
  if (typeof value !== "string") {
    return [];
  }
  const origins = [];
  for (const item of value.split(",")) {
    const candidate = item.trim();
    if (!candidate || candidate === "*") {
      continue;
    }
    try {
      const url = new URL(candidate);
      if (url.protocol === "https:" && url.origin === candidate.replace(/\/$/, "")) {
        origins.push(url.origin);
      }
    } catch {
    }
  }
  return [...new Set(origins)];
}
__name(parseAllowedOrigins, "parseAllowedOrigins");
function resolveCorsOrigin(origin, allowedOriginsValue) {
  if (!origin) {
    return null;
  }
  let normalizedOrigin;
  try {
    normalizedOrigin = new URL(origin).origin;
  } catch {
    return null;
  }
  return parseAllowedOrigins(allowedOriginsValue).includes(
    normalizedOrigin
  ) ? normalizedOrigin : null;
}
__name(resolveCorsOrigin, "resolveCorsOrigin");
function responseHeaders(corsOrigin, requestId, preflight = false) {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store, max-age=0",
    pragma: "no-cache",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "x-request-id": requestId
  });
  if (corsOrigin) {
    headers.set("access-control-allow-origin", corsOrigin);
    headers.set("vary", "Origin");
    if (preflight) {
      headers.set(
        "access-control-allow-methods",
        "GET, POST, PATCH, OPTIONS"
      );
      headers.set(
        "access-control-allow-headers",
        "Authorization, Content-Type, Idempotency-Key"
      );
      headers.set("access-control-max-age", "600");
    }
  }
  return headers;
}
__name(responseHeaders, "responseHeaders");
function successResponse(payload, status, corsOrigin, requestId) {
  return new Response(
    JSON.stringify({
      ok: true,
      ...payload,
      requestId
    }),
    {
      status,
      headers: responseHeaders(corsOrigin, requestId)
    }
  );
}
__name(successResponse, "successResponse");
function errorResponse(status, code, message, corsOrigin, requestId) {
  return new Response(
    JSON.stringify({
      ok: false,
      error: {
        code,
        message
      },
      requestId
    }),
    {
      status,
      headers: responseHeaders(corsOrigin, requestId)
    }
  );
}
__name(errorResponse, "errorResponse");
function routeNotFoundResponse(method, path, corsOrigin, requestId) {
  const knownMethods = {
    "/health": ["GET"],
    "/v1/system/version": ["GET"],
    "/v1/auth/admin": ["POST"],
    "/v1/auth/staff": ["POST"],
    "/v1/auth/member": ["POST"],
    "/v1/auth/member/demo": ["POST"],
    "/v1/auth/logout": ["POST"],
    "/v1/member/link/request": ["POST"],
    "/v1/member/home": ["GET"],
    "/v1/system/check": ["POST"],
    "/v1/demo/prepare": ["POST"],
    "/v1/staff": ["GET", "POST"],
    "/v1/vehicles": ["GET", "POST"],
    "/v1/riders": ["GET", "POST"],
    "/v1/guardians": ["GET", "POST"],
    "/v1/guardian-rider-links": ["GET", "POST"],
    "/v1/locations": ["GET", "POST"],
    "/v1/regular-schedules": ["GET", "POST"],
    "/v1/runs": ["GET"],
    "/v1/runs/generate": ["POST"],
    "/v1/change-requests": ["GET", "POST"],
    "/v1/dashboard/today": ["GET"]
  };
  let allowed = knownMethods[path] || null;
  const dynamicMethods = [
    [/^\/v1\/staff\/[0-9a-f-]{36}$/i, ["PATCH"]],
    [/^\/v1\/vehicles\/[0-9a-f-]{36}$/i, ["PATCH"]],
    [/^\/v1\/riders\/[0-9a-f-]{36}$/i, ["GET", "PATCH"]],
    [/^\/v1\/guardians\/[0-9a-f-]{36}$/i, ["PATCH"]],
    [/^\/v1\/locations\/[0-9a-f-]{36}$/i, ["PATCH"]],
    [
      /^\/v1\/regular-schedules\/[0-9a-f-]{36}$/i,
      ["PATCH"]
    ],
    [/^\/v1\/runs\/[0-9a-f-]{36}$/i, ["GET", "PATCH"]],
    [/^\/v1\/runs\/[0-9a-f-]{36}\/staff$/i, ["POST"]],
    [
      /^\/v1\/runs\/[0-9a-f-]{36}\/staff\/remove$/i,
      ["POST"]
    ],
    [/^\/v1\/stops\/[0-9a-f-]{36}\/events$/i, ["POST"]],
    [/^\/v1\/stops\/[0-9a-f-]{36}\/correct$/i, ["POST"]],
    [
      /^\/v1\/change-requests\/[0-9a-f-]{36}\/review$/i,
      ["POST"]
    ]
  ];
  if (!allowed) {
    for (const [pattern, methods] of dynamicMethods) {
      if (pattern.test(path)) {
        allowed = methods;
        break;
      }
    }
  }
  if (allowed && !allowed.includes(method)) {
    const response = errorResponse(
      405,
      "METHOD_NOT_ALLOWED",
      "\u3053\u306E\u64CD\u4F5C\u65B9\u6CD5\u306B\u306F\u5BFE\u5FDC\u3057\u3066\u3044\u307E\u305B\u3093\u3002",
      corsOrigin,
      requestId
    );
    response.headers.set("allow", allowed.join(", "));
    return response;
  }
  return errorResponse(
    404,
    "NOT_FOUND",
    "\u6307\u5B9A\u3055\u308C\u305FAPI\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002",
    corsOrigin,
    requestId
  );
}
__name(routeNotFoundResponse, "routeNotFoundResponse");
function normalizeError(error) {
  if (error instanceof AppError) {
    return error;
  }
  return new AppError(
    500,
    "INTERNAL_ERROR",
    "\u51E6\u7406\u4E2D\u306B\u30A8\u30E9\u30FC\u304C\u767A\u751F\u3057\u307E\u3057\u305F\u3002\u5C11\u3057\u5F85\u3063\u3066\u518D\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
    String(error?.stack || error?.message || error)
  );
}
__name(normalizeError, "normalizeError");
function logError(error, requestId, request) {
  const entry = {
    level: error.status >= 500 ? "error" : "warn",
    requestId,
    method: request.method,
    path: new URL(request.url).pathname,
    status: error.status,
    code: error.code
  };
  if (error.internalMessage) {
    entry.internal = error.internalMessage.slice(0, 500);
  }
  console.error(JSON.stringify(entry));
}
__name(logError, "logError");
export {
  worker_default as default
};
// Original R2 source map retained separately; candidate mapping removed.
