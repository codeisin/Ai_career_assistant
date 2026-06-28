# System Design Structure — ResumeGenAI

## 1) Overview
**ResumeGenAI** is a web application with:
- **Frontend**: React (Vite) single-page app
- **Backend**: Node.js + Express REST API
- **Database**: MongoDB via Mongoose
- **AI layer**: Google GenAI for interview report + resume PDF generation

Primary capabilities:
1. User registration/login/logout
2. Authenticated interview report generation from:
   - Resume PDF (uploaded)
   - User self description
   - Job description
3. Listing previously generated interview reports
4. Generating a personalized resume PDF from a saved interview report

---

## 2) High-level architecture

```text
┌──────────────────────────────┐
│           Frontend           │
│   React + Vite (SPA)         │
│                              │
│  - Auth UI (Register/Login) │
│  - Interview UI              │
└─────────────┬────────────────┘
              │ HTTP (HTTPS in prod)
              ▼
┌──────────────────────────────┐
│            Backend           │
│      Express REST API       │
│                              │
│  - Auth routes/controllers   │
│  - Interview routes          │
│  - Auth middleware           │
│  - File upload middleware   │
└─────────────┬────────────────┘
              │
              ▼
┌──────────────────────────────┐
│           Data Layer        │
│   MongoDB + Mongoose        │
│   - Users                    │
│   - Token blacklist          │
│   - Interview reports       │
└──────────────────────────────┘

┌──────────────────────────────┐
│             AI Layer        │
│   ai.service.js (GenAI)     │
│   - Interview report gen    │
│   - Resume PDF gen          │
└──────────────────────────────┘
```

---

## 3) Backend boundaries (module design)
Even though the project uses `controllers/`, `middlewares/`, `routes/`, and `services/`, you can conceptualize the backend as modules.

### 3.1 Auth module
**Responsibilities**
- Handle register/login/me/logout flows
- Issue and invalidate JWT sessions

**Current artifacts**
- `src/controllers/auth.controller.js`
- `src/routes/auth.routes.js`
- `src/middlewares/auth.middleware.js`
- `src/models/user.model.js`
- `src/models/blacklist.model.js`

**Key flows**
- `register`
  - validate request
  - normalize email
  - hash password (bcrypt)
  - create user
  - sign JWT
  - set cookie `token`
- `login`
  - find user by normalized email
  - compare password
  - sign JWT
  - set cookie `token`
- `get-me`
  - require auth middleware
  - return user profile (excluding password)
- `logout`
  - read cookie token
  - store token in blacklist
  - clear cookie

### 3.2 Interview module
**Responsibilities**
- Generate interview report (AI) using uploaded resume + user inputs
- Retrieve reports for the authenticated user
- Generate resume PDF for a specific saved report

**Current artifacts**
- `src/controllers/interviewer.controller.js`
- `src/routes/interview.route.js`
- `src/middlewares/file.middleware.js`
- `src/models/interviewReport.model.js`
- `src/services/ai.service.js`

**Key flows**
- `POST /api/interview/`
  - auth middleware checks JWT + blacklist
  - multer parses uploaded PDF to memory buffer
  - `pdf-parse` extracts resume text
  - `ai.service.js` generates structured interview report
  - persist report in MongoDB
  - return generated report
- `GET /api/interview/`
  - auth middleware
  - fetch reports for user (sorted by newest)
  - exclude large fields via projection
- `GET /api/interview/report/:interviewId`
  - auth middleware
  - ensure report belongs to user
- `POST /api/interview/resume/pdf/:interviewReportId`
  - auth middleware
  - load report data
  - `ai.service.js` generates resume PDF (application/pdf)
  - send PDF buffer with content headers

---

## 4) Data model responsibilities

### 4.1 User
- `username`
- `email` (normalized for lookup)
- `password` (hashed)

### 4.2 Token blacklist
- stores revoked JWTs to invalidate sessions without server-side token state
- fields likely include:
  - `token`

### 4.3 InterviewReport
- owned by a user (e.g., `user: ObjectId`)
- stores:
  - extracted resume text
  - self description
  - job description
  - AI-generated output fields (technical questions, behavioral questions, skill gaps, preparation plan, etc.)
- used later to re-generate a resume PDF

---

## 5) Request flow designs (system design view)

### 5.1 Authenticated request chain
For endpoints under `interviewRouter`:
1. **auth middleware** (`authUser`)
   - reads cookie `token`
   - checks blacklist
   - verifies JWT signature and extracts `req.user`
2. (for report generation) **file upload middleware**
   - multer loads uploaded PDF into `req.file.buffer`
3. Controller orchestrates:
   - parsing inputs (body + file)
   - calling AI service
   - persisting/fetching from DB
   - returning response

### 5.2 Interview report generation (POST /api/interview/)
**Inputs**
- `resume` (PDF file)
- `selfDescription`
- `jobDescription`

**Backend algorithm (conceptual)**
1. Extract text from PDF buffer using `pdf-parse`
2. Call `generateInterviewReport({resume, selfDescription, jobDescription})`
3. Persist full report to MongoDB for future retrieval
4. Return the persisted report (or the AI output)

### 5.3 Resume PDF generation (POST /api/interview/resume/pdf/:interviewReportId)
**Inputs**
- `interviewReportId`

**Backend algorithm (conceptual)**
1. Load report by id
2. Ensure ownership aligns with authenticated user (authorization)
3. Call `generateResumePdf({ resume, jobDescription, selfDescription })`
4. Return PDF with proper headers

---

## 6) Security design notes
Current approach in the codebase:
- JWT stored in a cookie named `token`
- auth middleware verifies signature using `JWT_SECRET`
- logout stores token into a blacklist collection

Recommended security improvements (future/backlog):
- cookie flags: `httpOnly`, `secure`, `sameSite`
- rate limiting for auth endpoints
- request body validation (e.g., with zod schemas) at controllers
- enforce file type + stricter upload validation
- add timeouts/retries and guardrails around AI generation

---

## 7) Scalability/performance considerations
Current synchronous flow:
- PDF parsing and AI generation are performed during the request lifecycle.

Scalability options (future/backlog):
- move AI generation to background jobs (queue)
- store uploaded PDFs in object storage (S3) instead of memory
- cache repeated AI prompts/outputs by prompt hash or report id

---

## 8) Typed folder structure (recommended system-design alignment)
Below is a **typed**, boundary-focused folder structure that matches your current codebase but makes module ownership explicit.

### Typed types (conceptual)
```ts
type BackendModule = {
  name: string;
  responsibilities: string[];
  paths: string[];
};

type FrontendFeature = {
  name: string;
  routes: string[];
  services: string[];
  components: string[];
};
```

### Backend (Express)
```text
Backend/
  server.js
  src/
    app.js
    config/
      database.js
    modules/
      auth/
        routes.ts                 // src/routes/auth.routes.js
        controllers.ts            // src/controllers/auth.controller.js
        middleware.ts            // src/middlewares/auth.middleware.js
        models.ts                 // src/models/*
        index.ts
      interview/
        routes.ts                // src/routes/interview.route.js
        controllers.ts           // src/controllers/interviewer.controller.js
        middleware.ts            // src/middlewares/file.middleware.js
        models.ts                // src/models/interviewReport.model.js
        services.ts              // src/services/ai.service.js
        index.ts
    shared/
      utils.ts
      errors.ts
```

### Frontend (React)
```text
Frontend/
  src/
    shared/
      api/http.ts              // axios instance/config
    features/
      auth/
        pages/
          Login.jsx
          Register.jsx
        components/
          Protected.jsx
        hooks/
          useAuth.js
        services/
          auth.api.js
        state/
          auth.context.jsx
      interview/
        pages/
          Home.jsx
          Interview.jsx
        hooks/
          useInterview.js
        services/
          interview.api.js
        state/
          interview.context.jsx
        styles/
          home.scss
          interview.scss
```

---

## 9) Current endpoint map (as used by the backend)
- **Auth** (`/api/auth`)

  - `POST /register`
  - `POST /login`
  - `GET /get-me`
  - `GET /logout`

- **Interview** (`/api/interview`)
  - `POST /` (multipart form-data with `resume`)
  - `GET /` (list reports)
  - `GET /report/:interviewId`
  - `POST /resume/pdf/:interviewReportId` (returns PDF)

