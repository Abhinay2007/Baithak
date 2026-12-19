# Deploy Baithak backend to AWS Lambda

The Lambda package uses Java 21, API Gateway HTTP API v2, the Spring Boot 4 Serverless Java Container adapter, and the Linux x86_64 OR-Tools native library.

## Prerequisites

- AWS CLI configured for the AWS account and region that will host the function.
- AWS SAM CLI and Docker installed.
- A Supabase project with the `saved_plans` table already created.
- The deployed frontend origin, Supabase URL, Supabase service role key, and Sarvam API key.

## Build and run locally with SAM

From this `backend` directory:

```sh
sam build
sam local start-api --env-vars sam-env.json
```

Create `sam-env.json` locally with your own values. Do not commit it:

```json
{
  "BaithakFunction": {
    "APP_CORS_ALLOWED_ORIGINS": "http://localhost:5173",
    "SUPABASE_URL": "https://your-project-id.supabase.co",
    "SUPABASE_SERVICE_ROLE_KEY": "your-server-side-key",
    "SARVAM_API_KEY": "your-sarvam-key"
  }
}
```

SAM serves the API locally at `http://127.0.0.1:3000`. Try the 400-guest plan against `/solve` before deploying.

## Deploy

```sh
sam build
sam deploy --guided
```

Enter the production frontend origin and backend credentials when prompted. The template marks secret parameters `NoEcho`; for a production deployment, prefer loading Supabase and Sarvam secrets from AWS Secrets Manager and limit access to those secrets. The Lambda role currently needs CloudWatch Logs permissions only because saved plans are stored in Supabase.

After deployment, copy the `ApiUrl` stack output and set it as `VITE_API_BASE_URL` when building the frontend, then deploy the frontend again.

## Runtime notes

- The template configures 4 GB memory, a 30-second Lambda timeout, and SnapStart on published versions. The solver can use up to 25 seconds, so check end-to-end latency on a cold start and reduce the solver time limit or use an asynchronous solve flow if requests approach the API Gateway timeout.
- The template targets x86_64 to match the packaged OR-Tools native library. Change the Maven native-artifact exclusions and the Lambda architecture together if switching to arm64.
- `InMemoryRepository` data is instance-local and temporary in Lambda. The current browser sends the guest/table plan with solve and resolve requests; do not depend on `/guests` or `/tables` in-memory data surviving across invocations.
