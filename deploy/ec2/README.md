# Deploy the backend to EC2

This runs the regular Spring Boot application in Docker on an EC2 instance. Caddy handles HTTPS and forwards requests to the backend; port 8085 stays private to the Docker network. Supabase holds saved plans, and the React frontend remains hosted on Amplify.

## 1. Create the EC2 instance

For the 400-guest solver, use an Ubuntu 24.04 LTS x86_64 instance with at least 4 GiB RAM (for example, `t3.medium`) and a 20 GiB gp3 root volume. The Java solver needs more memory than a small 1 GiB instance. Choose the AWS region closest to your users.

Create or select a security group with these inbound rules:

| Port | Source | Purpose |
| --- | --- | --- |
| 22 | Your current public IP only | SSH administration |
| 80 | `0.0.0.0/0` and `::/0` | Caddy HTTP challenge and HTTPS redirect |
| 443 | `0.0.0.0/0` and `::/0` | HTTPS API traffic |

Do not open port 8085. The backend is only reachable through Caddy. Allocate and associate an Elastic IP so the address stays stable after a stop/start.

## 2. Point an API hostname to EC2

Create a DNS `A` record such as `api.example.com` pointing to the instance's Elastic IP. Wait until that hostname resolves to the Elastic IP before starting Caddy; Caddy obtains and renews the HTTPS certificate automatically.

## 3. Install Docker on Ubuntu

Connect to the instance over SSH and install Docker Engine with the Compose plugin using Docker's official Ubuntu instructions: [Install Docker Engine on Ubuntu](https://docs.docker.com/engine/install/ubuntu/). Confirm both commands work:

```sh
docker --version
docker compose version
```

Then clone the Baithak repository on the instance (or copy the project files there) and enter the repository directory.

## 4. Configure the backend

Create the deployment environment file and edit it:

```sh
cp deploy/ec2/.env.example deploy/ec2/.env
nano deploy/ec2/.env
```

Set:

- `API_DOMAIN` to the DNS hostname pointing to the EC2 Elastic IP, for example `api.example.com`.
- `FRONTEND_ORIGIN` to the exact Amplify origin. For the current deployment, use `https://zk2fp5sbbh--baithak-frontend.amplify.app` with no trailing slash.
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to the server-side Supabase project values. Never put the service-role key in the frontend or commit this `.env` file.
- `SARVAM_API_KEY` if AI seating reports are needed. It may be left blank otherwise.

Make sure the Supabase `saved_plans` table is created with [`backend/supabase-schema.sql`](../../backend/supabase-schema.sql). The backend can solve plans without Sarvam, but saving/sharing requires working Supabase credentials.

## 5. Start the services

From the repository root on EC2:

```sh
docker compose --env-file deploy/ec2/.env -f deploy/ec2/compose.yaml up --build -d
```

The first build downloads Maven dependencies and the Java base images, so it can take a few minutes. Caddy may need another moment to issue its HTTPS certificate. Check status and logs with:

```sh
docker compose --env-file deploy/ec2/.env -f deploy/ec2/compose.yaml ps
docker compose --env-file deploy/ec2/.env -f deploy/ec2/compose.yaml logs -f backend proxy
```

Check the API over HTTPS, replacing the hostname with your own:

```sh
curl -i https://api.example.com/guests
```

An empty guest list is a valid response. Then in the AWS Amplify app, set the build environment variable `VITE_API_BASE_URL` to `https://api.example.com`, save it, and redeploy/rebuild the frontend. The URL must be the HTTPS API hostname, with no trailing slash.

## 6. Deploy later updates

After pulling the latest code on EC2, rebuild and restart the services:

```sh
docker compose --env-file deploy/ec2/.env -f deploy/ec2/compose.yaml up --build -d
```

To stop the containers while keeping the instance and its storage:

```sh
docker compose --env-file deploy/ec2/.env -f deploy/ec2/compose.yaml down
```

Stopping containers does not stop EC2 billing. Stop or terminate the instance in the EC2 console when it is no longer needed; an Elastic IP and EBS volume may still incur charges depending on their state. Check the AWS Pricing Calculator for current regional prices.

## Notes

- This is a single-instance deployment. Keep the instance updated and restrict SSH to your IP.
- Caddy stores certificate data in Docker volumes, so keep those volumes when updating the stack.
- Guests and tables sent through `/guests` and `/tables` are held in backend memory. Saved and shared plan snapshots persist in Supabase.
- The deployment file is ignored by Git. Back it up securely and use AWS Systems Manager Parameter Store or Secrets Manager if you want to avoid keeping production secrets in a local `.env` file.
