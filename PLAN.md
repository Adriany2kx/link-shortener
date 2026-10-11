# Link Shortener Pro - Technical Plan

> SaaS portfolio project: URL shortener with analytics and subscription billing
> Timeline: 2-3 weeks | Stack: React + TypeScript + Node + Prisma + Auth0 + Stripe

---

## Table of Contents

1. [Project Structure](#1-project-structure)
2. [Database Schema](#2-database-schema)
3. [Authentication (Auth0)](#3-authentication-auth0)
4. [API Routes](#4-api-routes)
5. [Public API (Developer Access)](#5-public-api-developer-access)
6. [Frontend Pages](#6-frontend-pages)
7. [Stripe Integration](#7-stripe-integration)
8. [Redirect & Click Tracking](#8-redirect--click-tracking)
9. [Testing Strategy](#9-testing-strategy)
10. [Deployment (DigitalOcean)](#10-deployment-digitalocean)
11. [Development Phases](#11-development-phases)
12. [Environment Variables](#12-environment-variables)
13. [README Case Study Template](#13-readme-case-study-template)

---

## 1. Project Structure

Monorepo with npm workspaces:

```
link-shortener/
├── apps/
│   ├── web/                    # React + Vite + Tailwind
│   │   ├── src/
│   │   │   ├── components/
│   │   │   ├── pages/
│   │   │   ├── hooks/
│   │   │   ├── lib/
│   │   │   ├── types/
│   │   │   └── main.tsx
│   │   ├── __tests__/          # Frontend tests
│   │   ├── index.html
│   │   ├── vite.config.ts
│   │   ├── tailwind.config.js
│   │   └── package.json
│   │
│   └── api/                    # Express + Prisma
│       ├── src/
│       │   ├── controllers/
│       │   ├── services/
│       │   ├── middleware/
│       │   ├── routes/
│       │   ├── lib/
│       │   │   ├── prisma.ts   # Singleton instance
│       │   │   └── qrcode.ts   # QR generation
│       │   ├── config/
│       │   │   ├── env.ts      # Zod validation
│       │   │   └── plans.ts    # Plan limits
│       │   └── index.ts
│       ├── __tests__/          # API tests
│       ├── prisma/
│       │   └── schema.prisma
│       └── package.json
│
├── packages/
│   └── shared/                 # Shared types
│       ├── src/
│       │   └── types.ts
│       └── package.json
│
├── package.json                # Workspaces root
├── tsconfig.json
└── README.md
```

### Root package.json

```json
{
  "name": "link-shortener",
  "private": true,
  "workspaces": ["apps/*", "packages/*"],
  "scripts": {
    "dev": "npm run dev --workspaces --if-present",
    "build": "npm run build --workspaces --if-present",
    "dev:web": "npm run dev --workspace=apps/web",
    "dev:api": "npm run dev --workspace=apps/api",
    "test": "npm run test --workspaces --if-present",
    "test:api": "npm run test --workspace=apps/api",
    "test:web": "npm run test --workspace=apps/web",
    "db:studio": "npm run db:studio --workspace=apps/api",
    "db:migrate": "npm run db:migrate --workspace=apps/api",
    "type-check": "tsc --noEmit"
  }
}
```

---

## 2. Database Schema

### Prisma Schema (apps/api/prisma/schema.prisma)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id               String    @id @default(cuid())
  auth0Id          String    @unique
  email            String    @unique
  plan             Plan      @default(FREE)
  stripeCustomerId String?
  apiKey           String?   @unique  // For public API access
  apiKeyCreatedAt  DateTime?
  links            Link[]
  createdAt        DateTime  @default(now())
  updatedAt        DateTime  @updatedAt
}

enum Plan {
  FREE
  PRO
}

model Link {
  id          String    @id @default(cuid())
  userId      String
  user        User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  originalUrl String
  slug        String    @unique
  customSlug  Boolean   @default(false)  // Track if user-defined
  clickCount  Int       @default(0)
  expiresAt   DateTime?                   // Optional expiration
  clicks      Click[]
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  @@index([userId])
  @@index([slug])
  @@index([expiresAt])
}

model Click {
  id        String   @id @default(cuid())
  linkId    String
  link      Link     @relation(fields: [linkId], references: [id], onDelete: Cascade)
  timestamp DateTime @default(now())
  referrer  String?
  country   String?
  device    String?  // mobile, tablet, desktop
  browser   String?  // chrome, firefox, safari, etc.
  os        String?  // windows, macos, linux, ios, android
  userAgent String?

  @@index([linkId])
  @@index([timestamp])
}
```

### Plan Limits & Features

```typescript
// apps/api/src/config/plans.ts
export const PLAN_LIMITS = {
  FREE: {
    maxLinks: 50,
    customSlugs: false,
    linkExpiration: false,
    apiAccess: false,
    exportData: false,
  },
  PRO: {
    maxLinks: Infinity,
    customSlugs: true,
    linkExpiration: true,
    apiAccess: true,
    exportData: true,
  },
} as const;

export type PlanFeatures = typeof PLAN_LIMITS[keyof typeof PLAN_LIMITS];
```

---

## 3. Authentication (Auth0)

### Auth0 Dashboard Setup

1. **Create Application**
   - Go to Auth0 Dashboard → Applications → Create Application
   - Name: "Link Shortener"
   - Type: "Single Page Application"

2. **Configure Application Settings**
   ```
   Allowed Callback URLs:
     http://localhost:5173/callback
     https://yourdomain.com/callback

   Allowed Logout URLs:
     http://localhost:5173
     https://yourdomain.com

   Allowed Web Origins:
     http://localhost:5173
     https://yourdomain.com
   ```

3. **Create API**
   - Go to Applications → APIs → Create API
   - Name: "Link Shortener API"
   - Identifier: `https://api.link-shortener.com` (this is your AUDIENCE)
   - Signing Algorithm: RS256

### Frontend Auth (apps/web)

```bash
npm install @auth0/auth0-react
```

```tsx
// apps/web/src/main.tsx
import { Auth0Provider } from '@auth0/auth0-react';

<Auth0Provider
  domain={import.meta.env.VITE_AUTH0_DOMAIN}
  clientId={import.meta.env.VITE_AUTH0_CLIENT_ID}
  authorizationParams={{
    redirect_uri: `${window.location.origin}/callback`,
    audience: import.meta.env.VITE_AUTH0_AUDIENCE,
  }}
>
  <App />
</Auth0Provider>
```

```tsx
// apps/web/src/hooks/useApi.ts
import { useAuth0 } from '@auth0/auth0-react';

export function useApi() {
  const { getAccessTokenSilently } = useAuth0();

  const fetchWithAuth = async (url: string, options: RequestInit = {}) => {
    const token = await getAccessTokenSilently();
    return fetch(`${import.meta.env.VITE_API_URL}${url}`, {
      ...options,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
  };

  return { fetchWithAuth };
}
```

### Backend Auth (apps/api)

```bash
npm install express-oauth2-jwt-bearer
```

```typescript
// apps/api/src/middleware/auth.ts
import { auth } from 'express-oauth2-jwt-bearer';

export const requireAuth = auth({
  audience: process.env.AUTH0_AUDIENCE,
  issuerBaseURL: `https://${process.env.AUTH0_DOMAIN}`,
  tokenSigningAlg: 'RS256',
});

// Get user ID from token
export const getUserId = (req: Request): string => {
  return req.auth?.payload.sub as string;
};
```

```typescript
// apps/api/src/middleware/ensureUser.ts
// Creates user in DB on first API call if doesn't exist
import { prisma } from '../lib/prisma';
import { getUserId } from './auth';

export const ensureUser = async (req: Request, res: Response, next: NextFunction) => {
  const auth0Id = getUserId(req);

  let user = await prisma.user.findUnique({ where: { auth0Id } });

  if (!user) {
    const email = req.auth?.payload.email as string;
    user = await prisma.user.create({
      data: { auth0Id, email },
    });
  }

  req.user = user;
  next();
};
```

---

## 4. API Routes

### Route Structure

```typescript
// apps/api/src/routes/index.ts
import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { ensureUser } from '../middleware/ensureUser';
import { requireApiKey } from '../middleware/apiKey';

const router = Router();

// Public routes
router.get('/health', (req, res) => res.json({ status: 'ok' }));
router.get('/r/:slug', redirectController.redirect);

// Protected routes (Auth0 JWT)
router.use('/api', requireAuth, ensureUser);
router.get('/api/me', userController.getMe);
router.post('/api/links', linksController.create);
router.get('/api/links', linksController.list);
router.get('/api/links/:id', linksController.get);
router.patch('/api/links/:id', linksController.update);
router.delete('/api/links/:id', linksController.delete);
router.get('/api/links/:id/clicks', linksController.getClicks);
router.get('/api/links/:id/qr', linksController.getQrCode);
router.post('/api/links/bulk', linksController.bulkCreate);
router.delete('/api/links/bulk', linksController.bulkDelete);
router.get('/api/export/links', exportController.exportLinks);
router.get('/api/export/clicks/:linkId', exportController.exportClicks);

// API Key management
router.post('/api/api-keys', apiKeyController.generate);
router.delete('/api/api-keys', apiKeyController.revoke);

// Stripe
router.post('/api/checkout', stripeController.createCheckout);
router.post('/api/billing-portal', stripeController.createPortal);

// Public API (API Key auth) - see Section 5
router.use('/v1', requireApiKey);
// ... public API routes

export default router;
```

### API Endpoints Detail

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/health` | Health check | No |
| GET | `/r/:slug` | Redirect + track click | No |
| GET | `/api/me` | Get current user | JWT |
| POST | `/api/links` | Create link | JWT |
| GET | `/api/links` | List user's links | JWT |
| GET | `/api/links/:id` | Get link details | JWT |
| PATCH | `/api/links/:id` | Update link | JWT |
| DELETE | `/api/links/:id` | Delete link | JWT |
| GET | `/api/links/:id/clicks` | Get click analytics | JWT |
| GET | `/api/links/:id/qr` | Get QR code (PNG) | JWT |
| POST | `/api/links/bulk` | Create multiple links | JWT |
| DELETE | `/api/links/bulk` | Delete multiple links | JWT |
| GET | `/api/export/links` | Export links as CSV | JWT |
| GET | `/api/export/clicks/:linkId` | Export clicks as CSV | JWT |
| POST | `/api/api-keys` | Generate API key | JWT |
| DELETE | `/api/api-keys` | Revoke API key | JWT |
| POST | `/api/checkout` | Create Stripe checkout | JWT |
| POST | `/api/billing-portal` | Create billing portal | JWT |
| POST | `/webhooks/stripe` | Stripe webhook | Signature |

### Links Service (with new features)

```typescript
// apps/api/src/services/links.service.ts
import { prisma } from '../lib/prisma';
import { nanoid } from 'nanoid';
import { PLAN_LIMITS } from '../config/plans';
import { User } from '@prisma/client';
import { AppError } from '../lib/errors';

interface CreateLinkInput {
  originalUrl: string;
  customSlug?: string;
  expiresAt?: Date;
}

export class LinksService {
  async createLink(user: User, input: CreateLinkInput) {
    const { originalUrl, customSlug, expiresAt } = input;
    const limits = PLAN_LIMITS[user.plan];

    // Check link count limit
    const linkCount = await prisma.link.count({ where: { userId: user.id } });
    if (linkCount >= limits.maxLinks) {
      throw new AppError('Link limit reached. Upgrade to Pro for unlimited links.', 403);
    }

    // Custom slug validation (Pro only)
    let slug: string;
    let isCustomSlug = false;

    if (customSlug) {
      if (!limits.customSlugs) {
        throw new AppError('Custom slugs require Pro plan.', 403);
      }

      // Validate custom slug format
      if (!/^[a-zA-Z0-9-_]{3,30}$/.test(customSlug)) {
        throw new AppError('Slug must be 3-30 characters, alphanumeric with - and _', 400);
      }

      // Check uniqueness
      const existing = await prisma.link.findUnique({ where: { slug: customSlug } });
      if (existing) {
        throw new AppError('This slug is already taken.', 409);
      }

      slug = customSlug;
      isCustomSlug = true;
    } else {
      slug = nanoid(8);
    }

    // Link expiration (Pro only)
    if (expiresAt && !limits.linkExpiration) {
      throw new AppError('Link expiration requires Pro plan.', 403);
    }

    return prisma.link.create({
      data: {
        userId: user.id,
        originalUrl,
        slug,
        customSlug: isCustomSlug,
        expiresAt,
      },
    });
  }

  async getLink(linkId: string, userId: string) {
    const link = await prisma.link.findUnique({ where: { id: linkId } });

    if (!link) throw new AppError('Link not found', 404);
    if (link.userId !== userId) throw new AppError('Forbidden', 403);

    return link;
  }

  async updateLink(linkId: string, userId: string, data: Partial<CreateLinkInput>) {
    const link = await this.getLink(linkId, userId);
    const user = await prisma.user.findUnique({ where: { id: userId } });
    const limits = PLAN_LIMITS[user!.plan];

    // Validate custom slug change
    if (data.customSlug && data.customSlug !== link.slug) {
      if (!limits.customSlugs) {
        throw new AppError('Custom slugs require Pro plan.', 403);
      }

      const existing = await prisma.link.findUnique({ where: { slug: data.customSlug } });
      if (existing && existing.id !== linkId) {
        throw new AppError('This slug is already taken.', 409);
      }
    }

    return prisma.link.update({
      where: { id: linkId },
      data: {
        originalUrl: data.originalUrl,
        slug: data.customSlug || link.slug,
        customSlug: !!data.customSlug,
        expiresAt: data.expiresAt,
      },
    });
  }

  async deleteLink(linkId: string, userId: string) {
    await this.getLink(linkId, userId);
    await prisma.link.delete({ where: { id: linkId } });
  }

  async getClicks(linkId: string, userId: string, options?: {
    startDate?: Date;
    endDate?: Date;
    groupBy?: 'day' | 'hour';
  }) {
    await this.getLink(linkId, userId);

    const where: any = { linkId };
    if (options?.startDate || options?.endDate) {
      where.timestamp = {};
      if (options.startDate) where.timestamp.gte = options.startDate;
      if (options.endDate) where.timestamp.lte = options.endDate;
    }

    const clicks = await prisma.click.findMany({
      where,
      orderBy: { timestamp: 'desc' },
    });

    // Aggregate by device, browser, country, referrer
    const stats = {
      total: clicks.length,
      byDevice: this.countBy(clicks, 'device'),
      byBrowser: this.countBy(clicks, 'browser'),
      byCountry: this.countBy(clicks, 'country'),
      byReferrer: this.countBy(clicks, 'referrer'),
      byDay: this.groupByDay(clicks),
    };

    return { clicks, stats };
  }

  private countBy(items: any[], key: string): Record<string, number> {
    return items.reduce((acc, item) => {
      const value = item[key] || 'unknown';
      acc[value] = (acc[value] || 0) + 1;
      return acc;
    }, {});
  }

  private groupByDay(clicks: any[]): Record<string, number> {
    return clicks.reduce((acc, click) => {
      const day = click.timestamp.toISOString().split('T')[0];
      acc[day] = (acc[day] || 0) + 1;
      return acc;
    }, {});
  }
}
```

### QR Code Generation

```typescript
// apps/api/src/lib/qrcode.ts
import QRCode from 'qrcode';

export async function generateQrCode(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, {
    type: 'png',
    width: 300,
    margin: 2,
    color: {
      dark: '#000000',
      light: '#ffffff',
    },
  });
}
```

```typescript
// apps/api/src/controllers/links.controller.ts (QR endpoint)
async getQrCode(req: Request, res: Response) {
  const link = await linksService.getLink(req.params.id, req.user.id);
  const shortUrl = `${process.env.BASE_URL}/r/${link.slug}`;
  const qrBuffer = await generateQrCode(shortUrl);

  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Disposition', `inline; filename="${link.slug}-qr.png"`);
  res.send(qrBuffer);
}
```

### CSV Export

```typescript
// apps/api/src/services/export.service.ts
import { Parser } from 'json2csv';
import { prisma } from '../lib/prisma';
import { PLAN_LIMITS } from '../config/plans';
import { User } from '@prisma/client';
import { AppError } from '../lib/errors';

export class ExportService {
  async exportLinks(user: User): Promise<string> {
    if (!PLAN_LIMITS[user.plan].exportData) {
      throw new AppError('Data export requires Pro plan.', 403);
    }

    const links = await prisma.link.findMany({
      where: { userId: user.id },
      select: {
        slug: true,
        originalUrl: true,
        clickCount: true,
        customSlug: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    const parser = new Parser({
      fields: ['slug', 'originalUrl', 'clickCount', 'customSlug', 'expiresAt', 'createdAt'],
    });

    return parser.parse(links);
  }

  async exportClicks(user: User, linkId: string): Promise<string> {
    if (!PLAN_LIMITS[user.plan].exportData) {
      throw new AppError('Data export requires Pro plan.', 403);
    }

    // Verify ownership
    const link = await prisma.link.findUnique({ where: { id: linkId } });
    if (!link || link.userId !== user.id) {
      throw new AppError('Link not found', 404);
    }

    const clicks = await prisma.click.findMany({
      where: { linkId },
      select: {
        timestamp: true,
        referrer: true,
        country: true,
        device: true,
        browser: true,
        os: true,
      },
    });

    const parser = new Parser({
      fields: ['timestamp', 'referrer', 'country', 'device', 'browser', 'os'],
    });

    return parser.parse(clicks);
  }
}
```

---

## 5. Public API (Developer Access)

Pro users get API key access for programmatic link creation.

### API Key Middleware

```typescript
// apps/api/src/middleware/apiKey.ts
import { prisma } from '../lib/prisma';
import { PLAN_LIMITS } from '../config/plans';

export const requireApiKey = async (req: Request, res: Response, next: NextFunction) => {
  const apiKey = req.headers['x-api-key'] as string;

  if (!apiKey) {
    return res.status(401).json({ error: 'API key required' });
  }

  const user = await prisma.user.findUnique({ where: { apiKey } });

  if (!user) {
    return res.status(401).json({ error: 'Invalid API key' });
  }

  if (!PLAN_LIMITS[user.plan].apiAccess) {
    return res.status(403).json({ error: 'API access requires Pro plan' });
  }

  req.user = user;
  next();
};
```

### API Key Generation

```typescript
// apps/api/src/services/apiKey.service.ts
import { randomBytes } from 'crypto';
import { prisma } from '../lib/prisma';
import { PLAN_LIMITS } from '../config/plans';
import { User } from '@prisma/client';

export class ApiKeyService {
  async generateKey(user: User): Promise<string> {
    if (!PLAN_LIMITS[user.plan].apiAccess) {
      throw new AppError('API access requires Pro plan.', 403);
    }

    const apiKey = `lsp_${randomBytes(24).toString('hex')}`; // lsp = link shortener pro

    await prisma.user.update({
      where: { id: user.id },
      data: {
        apiKey,
        apiKeyCreatedAt: new Date(),
      },
    });

    return apiKey;
  }

  async revokeKey(user: User): Promise<void> {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        apiKey: null,
        apiKeyCreatedAt: null,
      },
    });
  }
}
```

### Public API Routes

```typescript
// apps/api/src/routes/publicApi.ts
const router = Router();

// All routes require API key
router.use(requireApiKey);

// POST /v1/links - Create a short link
router.post('/links', async (req, res) => {
  const { url, slug, expiresAt } = req.body;
  const link = await linksService.createLink(req.user, {
    originalUrl: url,
    customSlug: slug,
    expiresAt: expiresAt ? new Date(expiresAt) : undefined,
  });
  res.status(201).json({
    id: link.id,
    shortUrl: `${process.env.BASE_URL}/r/${link.slug}`,
    originalUrl: link.originalUrl,
    slug: link.slug,
    expiresAt: link.expiresAt,
    createdAt: link.createdAt,
  });
});

// GET /v1/links/:slug/stats - Get link statistics
router.get('/links/:slug/stats', async (req, res) => {
  const link = await prisma.link.findUnique({
    where: { slug: req.params.slug },
  });
  if (!link || link.userId !== req.user.id) {
    return res.status(404).json({ error: 'Link not found' });
  }
  const { stats } = await linksService.getClicks(link.id, req.user.id);
  res.json(stats);
});

// DELETE /v1/links/:slug - Delete a link
router.delete('/links/:slug', async (req, res) => {
  const link = await prisma.link.findUnique({
    where: { slug: req.params.slug },
  });
  if (!link || link.userId !== req.user.id) {
    return res.status(404).json({ error: 'Link not found' });
  }
  await linksService.deleteLink(link.id, req.user.id);
  res.status(204).send();
});

export default router;
```

### Public API Documentation (for README)

```markdown
## API Reference

Base URL: `https://api.yourdomain.com/v1`

### Authentication

Include your API key in the `X-API-Key` header:
```bash
curl -H "X-API-Key: lsp_your_api_key" https://api.yourdomain.com/v1/links
```

### Create Short Link

```bash
POST /v1/links
Content-Type: application/json

{
  "url": "https://example.com/very/long/url",
  "slug": "my-custom-slug",  // optional, Pro only
  "expiresAt": "2024-12-31"  // optional, Pro only
}
```

Response:
```json
{
  "id": "clx123...",
  "shortUrl": "https://short.ly/r/my-custom-slug",
  "originalUrl": "https://example.com/very/long/url",
  "slug": "my-custom-slug",
  "expiresAt": "2024-12-31T00:00:00.000Z",
  "createdAt": "2024-01-15T10:30:00.000Z"
}
```

### Get Link Statistics

```bash
GET /v1/links/:slug/stats
```

### Delete Link

```bash
DELETE /v1/links/:slug
```
```

---

## 6. Frontend Pages

### Page Structure

```
/                       → Landing (public)
/login                  → Redirect to Auth0
/callback               → Auth0 callback
/pricing                → Pricing page (public)
/docs                   → API documentation (public)
/dashboard              → Link list + stats
/dashboard/new          → Create link form
/dashboard/links/:id    → Link detail + analytics
/dashboard/settings     → Account + billing + API key
```

### Key Components

```
components/
├── layout/
│   ├── DashboardLayout.tsx    # Sidebar + header
│   ├── Sidebar.tsx
│   └── Header.tsx
├── links/
│   ├── LinkCard.tsx           # Link preview card
│   ├── LinkForm.tsx           # Create/edit form (with custom slug, expiry)
│   ├── LinkList.tsx           # List with pagination
│   ├── BulkActions.tsx        # Multi-select toolbar
│   └── QrCodeModal.tsx        # Display/download QR code
├── analytics/
│   ├── ClickChart.tsx         # Recharts line chart
│   ├── StatsCards.tsx         # Total clicks, unique visitors
│   ├── DeviceBreakdown.tsx    # Pie chart: mobile/desktop/tablet
│   ├── GeoMap.tsx             # Country breakdown (optional)
│   ├── ReferrerList.tsx       # Top referrers table
│   └── ExportButton.tsx       # CSV export
├── billing/
│   ├── PlanBadge.tsx          # FREE/PRO indicator
│   ├── UpgradeModal.tsx       # Shown when limit hit
│   ├── PricingCard.tsx        # Plan comparison
│   └── ApiKeyManager.tsx      # Generate/revoke API key
└── ui/
    ├── Button.tsx
    ├── Input.tsx
    ├── Modal.tsx
    ├── Toast.tsx
    ├── Skeleton.tsx
    └── DatePicker.tsx         # For link expiration
```

### Link Form with Pro Features

```tsx
// apps/web/src/components/links/LinkForm.tsx
import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { DatePicker } from '../ui/DatePicker';
import { PlanBadge } from '../billing/PlanBadge';

interface LinkFormProps {
  onSubmit: (data: LinkFormData) => void;
  initialData?: LinkFormData;
}

export function LinkForm({ onSubmit, initialData }: LinkFormProps) {
  const { user } = useAuth();
  const isPro = user?.plan === 'PRO';

  const [url, setUrl] = useState(initialData?.originalUrl || '');
  const [customSlug, setCustomSlug] = useState(initialData?.slug || '');
  const [expiresAt, setExpiresAt] = useState<Date | null>(null);

  return (
    <form onSubmit={handleSubmit}>
      <Input
        label="Destination URL"
        value={url}
        onChange={setUrl}
        placeholder="https://example.com/your-long-url"
        required
      />

      <div className="mt-4">
        <Input
          label={
            <span className="flex items-center gap-2">
              Custom Slug
              {!isPro && <PlanBadge plan="PRO" size="sm" />}
            </span>
          }
          value={customSlug}
          onChange={setCustomSlug}
          placeholder="my-custom-link"
          disabled={!isPro}
          hint={isPro ? "Leave empty for auto-generated" : "Upgrade to Pro for custom slugs"}
        />
      </div>

      <div className="mt-4">
        <DatePicker
          label={
            <span className="flex items-center gap-2">
              Expiration Date
              {!isPro && <PlanBadge plan="PRO" size="sm" />}
            </span>
          }
          value={expiresAt}
          onChange={setExpiresAt}
          disabled={!isPro}
          minDate={new Date()}
          hint={isPro ? "Optional - link will stop working after this date" : "Upgrade to Pro"}
        />
      </div>

      <Button type="submit" className="mt-6">
        {initialData ? 'Update Link' : 'Create Short Link'}
      </Button>
    </form>
  );
}
```

### Analytics Dashboard

```tsx
// apps/web/src/pages/LinkDetail.tsx
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ClickChart } from '../components/analytics/ClickChart';
import { StatsCards } from '../components/analytics/StatsCards';
import { DeviceBreakdown } from '../components/analytics/DeviceBreakdown';
import { ReferrerList } from '../components/analytics/ReferrerList';
import { ExportButton } from '../components/analytics/ExportButton';
import { QrCodeModal } from '../components/links/QrCodeModal';

export function LinkDetail() {
  const { id } = useParams();
  const { data, isLoading } = useQuery({
    queryKey: ['link', id, 'clicks'],
    queryFn: () => fetchWithAuth(`/api/links/${id}/clicks`).then(r => r.json()),
  });

  if (isLoading) return <Skeleton />;

  const { clicks, stats } = data;

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1>Link Analytics</h1>
        <div className="flex gap-2">
          <QrCodeModal linkId={id} />
          <ExportButton linkId={id} />
        </div>
      </div>

      <StatsCards
        totalClicks={stats.total}
        uniqueCountries={Object.keys(stats.byCountry).length}
      />

      <div className="grid grid-cols-2 gap-6 mt-6">
        <ClickChart data={stats.byDay} />
        <DeviceBreakdown data={stats.byDevice} />
      </div>

      <ReferrerList data={stats.byReferrer} className="mt-6" />
    </div>
  );
}
```

---

## 7. Stripe Integration

### Stripe Dashboard Setup

1. **Create Product**
   - Products → Add Product
   - Name: "Link Shortener Pro"
   - Pricing: $9.00 / month, recurring

2. **Enable Customer Portal**
   - Settings → Billing → Customer Portal
   - Enable: Update payment method, Cancel subscription
   - Redirect: `https://yourdomain.com/dashboard/settings`

3. **Create Webhook**
   - Developers → Webhooks → Add Endpoint
   - URL: `https://yourdomain.com/webhooks/stripe`
   - Events:
     - `checkout.session.completed`
     - `customer.subscription.deleted`
     - `customer.subscription.updated`

### Backend Stripe Setup

```bash
npm install stripe
```

```typescript
// apps/api/src/lib/stripe.ts
import Stripe from 'stripe';

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2023-10-16',
});
```

### Stripe Controller

```typescript
// apps/api/src/controllers/stripe.controller.ts
import { stripe } from '../lib/stripe';
import { prisma } from '../lib/prisma';

export class StripeController {
  async createCheckout(req: Request, res: Response) {
    const user = req.user;

    let customerId = user.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: { userId: user.id },
      });
      customerId = customer.id;
      await prisma.user.update({
        where: { id: user.id },
        data: { stripeCustomerId: customerId },
      });
    }

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      line_items: [{
        price: process.env.STRIPE_PRO_PRICE_ID,
        quantity: 1,
      }],
      success_url: `${process.env.FRONTEND_URL}/dashboard?success=true`,
      cancel_url: `${process.env.FRONTEND_URL}/pricing`,
    });

    res.json({ url: session.url });
  }

  async createPortal(req: Request, res: Response) {
    const user = req.user;

    if (!user.stripeCustomerId) {
      return res.status(400).json({ error: 'No billing account' });
    }

    const session = await stripe.billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      return_url: `${process.env.FRONTEND_URL}/dashboard/settings`,
    });

    res.json({ url: session.url });
  }
}
```

### Webhook Handler

**CRITICAL:** This route must be registered BEFORE `express.json()` middleware.

```typescript
// apps/api/src/index.ts
import express from 'express';

const app = express();

// Stripe webhook FIRST (needs raw body)
app.post('/webhooks/stripe',
  express.raw({ type: 'application/json' }),
  stripeWebhookHandler
);

// Then JSON parser for everything else
app.use(express.json());
```

```typescript
// apps/api/src/controllers/stripe.webhook.ts
import { stripe } from '../lib/stripe';
import { prisma } from '../lib/prisma';
import Stripe from 'stripe';

export async function stripeWebhookHandler(req: Request, res: Response) {
  const sig = req.headers['stripe-signature'] as string;

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET!
    );
  } catch (err) {
    console.error('Webhook signature verification failed');
    return res.status(400).send('Webhook Error');
  }

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      await prisma.user.update({
        where: { stripeCustomerId: session.customer as string },
        data: { plan: 'PRO' },
      });
      break;
    }

    case 'customer.subscription.deleted': {
      const subscription = event.data.object as Stripe.Subscription;
      // Revoke API key when downgrading
      await prisma.user.update({
        where: { stripeCustomerId: subscription.customer as string },
        data: {
          plan: 'FREE',
          apiKey: null,
          apiKeyCreatedAt: null,
        },
      });
      break;
    }
  }

  res.json({ received: true });
}
```

---

## 8. Redirect & Click Tracking

### User Agent Parsing

```bash
npm install ua-parser-js
npm install -D @types/ua-parser-js
```

```typescript
// apps/api/src/lib/userAgent.ts
import UAParser from 'ua-parser-js';

interface ParsedUA {
  device: 'mobile' | 'tablet' | 'desktop';
  browser: string;
  os: string;
}

export function parseUserAgent(userAgent: string): ParsedUA {
  const parser = new UAParser(userAgent);
  const result = parser.getResult();

  let device: 'mobile' | 'tablet' | 'desktop' = 'desktop';
  if (result.device.type === 'mobile') device = 'mobile';
  else if (result.device.type === 'tablet') device = 'tablet';

  return {
    device,
    browser: result.browser.name || 'unknown',
    os: result.os.name || 'unknown',
  };
}
```

### Redirect Controller

```typescript
// apps/api/src/controllers/redirect.controller.ts
import { prisma } from '../lib/prisma';
import geoip from 'geoip-lite';
import { parseUserAgent } from '../lib/userAgent';

export class RedirectController {
  async redirect(req: Request, res: Response) {
    const { slug } = req.params;

    const link = await prisma.link.findUnique({ where: { slug } });

    if (!link) {
      return res.status(404).send('Link not found');
    }

    // Check expiration
    if (link.expiresAt && link.expiresAt < new Date()) {
      return res.status(410).send('This link has expired');
    }

    // Fire and forget - don't block redirect
    this.logClick(link.id, req).catch(console.error);

    // 302 temporary redirect (better for analytics)
    res.redirect(302, link.originalUrl);
  }

  private async logClick(linkId: string, req: Request) {
    const ip = req.ip || req.connection.remoteAddress || '';
    const geo = geoip.lookup(ip);
    const country = geo?.country || null;

    const userAgentString = req.get('user-agent') || '';
    const { device, browser, os } = parseUserAgent(userAgentString);

    await prisma.$transaction([
      prisma.click.create({
        data: {
          linkId,
          referrer: req.get('referer') || null,
          country,
          device,
          browser,
          os,
          userAgent: userAgentString,
        },
      }),
      prisma.link.update({
        where: { id: linkId },
        data: { clickCount: { increment: 1 } },
      }),
    ]);
  }
}
```

---

## 9. Testing Strategy

### Backend Tests (Jest + Supertest)

```bash
npm install -D jest @types/jest ts-jest supertest @types/supertest
```

```json
// apps/api/jest.config.js
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.ts'],
  setupFilesAfterEnv: ['<rootDir>/__tests__/setup.ts'],
};
```

```typescript
// apps/api/__tests__/setup.ts
import { prisma } from '../src/lib/prisma';

beforeEach(async () => {
  // Clean database before each test
  await prisma.click.deleteMany();
  await prisma.link.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});
```

### Example API Tests

```typescript
// apps/api/__tests__/links.test.ts
import request from 'supertest';
import { app } from '../src/index';
import { prisma } from '../src/lib/prisma';
import { createTestUser, getTestToken } from './helpers';

describe('Links API', () => {
  let token: string;
  let userId: string;

  beforeEach(async () => {
    const user = await createTestUser();
    userId = user.id;
    token = await getTestToken(user);
  });

  describe('POST /api/links', () => {
    it('creates a link with auto-generated slug', async () => {
      const res = await request(app)
        .post('/api/links')
        .set('Authorization', `Bearer ${token}`)
        .send({ originalUrl: 'https://example.com' });

      expect(res.status).toBe(201);
      expect(res.body.slug).toHaveLength(8);
      expect(res.body.originalUrl).toBe('https://example.com');
    });

    it('rejects custom slug for free users', async () => {
      const res = await request(app)
        .post('/api/links')
        .set('Authorization', `Bearer ${token}`)
        .send({
          originalUrl: 'https://example.com',
          customSlug: 'my-link',
        });

      expect(res.status).toBe(403);
      expect(res.body.error).toContain('Pro plan');
    });

    it('enforces link limit for free users', async () => {
      // Create 50 links
      for (let i = 0; i < 50; i++) {
        await prisma.link.create({
          data: {
            userId,
            originalUrl: `https://example.com/${i}`,
            slug: `slug${i}`,
          },
        });
      }

      const res = await request(app)
        .post('/api/links')
        .set('Authorization', `Bearer ${token}`)
        .send({ originalUrl: 'https://example.com/51' });

      expect(res.status).toBe(403);
      expect(res.body.error).toContain('limit');
    });
  });

  describe('GET /api/links/:id', () => {
    it('returns link details for owner', async () => {
      const link = await prisma.link.create({
        data: {
          userId,
          originalUrl: 'https://example.com',
          slug: 'test123',
        },
      });

      const res = await request(app)
        .get(`/api/links/${link.id}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.slug).toBe('test123');
    });

    it('returns 403 for non-owner', async () => {
      const otherUser = await createTestUser({ email: 'other@test.com' });
      const link = await prisma.link.create({
        data: {
          userId: otherUser.id,
          originalUrl: 'https://example.com',
          slug: 'other123',
        },
      });

      const res = await request(app)
        .get(`/api/links/${link.id}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(403);
    });
  });

  describe('DELETE /api/links/:id', () => {
    it('deletes link and associated clicks', async () => {
      const link = await prisma.link.create({
        data: {
          userId,
          originalUrl: 'https://example.com',
          slug: 'todelete',
        },
      });

      await prisma.click.create({
        data: { linkId: link.id },
      });

      const res = await request(app)
        .delete(`/api/links/${link.id}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(204);

      const deletedLink = await prisma.link.findUnique({ where: { id: link.id } });
      expect(deletedLink).toBeNull();

      const clicks = await prisma.click.findMany({ where: { linkId: link.id } });
      expect(clicks).toHaveLength(0);
    });
  });
});

describe('Redirect', () => {
  it('redirects to original URL', async () => {
    const user = await createTestUser();
    await prisma.link.create({
      data: {
        userId: user.id,
        originalUrl: 'https://example.com/target',
        slug: 'redirect-test',
      },
    });

    const res = await request(app).get('/r/redirect-test');

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('https://example.com/target');
  });

  it('returns 404 for unknown slug', async () => {
    const res = await request(app).get('/r/nonexistent');
    expect(res.status).toBe(404);
  });

  it('returns 410 for expired link', async () => {
    const user = await createTestUser();
    await prisma.link.create({
      data: {
        userId: user.id,
        originalUrl: 'https://example.com',
        slug: 'expired-link',
        expiresAt: new Date('2020-01-01'),
      },
    });

    const res = await request(app).get('/r/expired-link');
    expect(res.status).toBe(410);
  });
});
```

### Frontend Tests (Vitest + React Testing Library)

```bash
npm install -D vitest @testing-library/react @testing-library/jest-dom jsdom
```

```typescript
// apps/web/__tests__/LinkForm.test.tsx
import { render, screen, fireEvent } from '@testing-library/react';
import { LinkForm } from '../src/components/links/LinkForm';
import { AuthContext } from '../src/context/AuthContext';

const mockUser = (plan: 'FREE' | 'PRO') => ({
  id: '1',
  email: 'test@test.com',
  plan,
});

describe('LinkForm', () => {
  it('disables custom slug for free users', () => {
    render(
      <AuthContext.Provider value={{ user: mockUser('FREE') }}>
        <LinkForm onSubmit={jest.fn()} />
      </AuthContext.Provider>
    );

    const slugInput = screen.getByLabelText(/custom slug/i);
    expect(slugInput).toBeDisabled();
  });

  it('enables custom slug for pro users', () => {
    render(
      <AuthContext.Provider value={{ user: mockUser('PRO') }}>
        <LinkForm onSubmit={jest.fn()} />
      </AuthContext.Provider>
    );

    const slugInput = screen.getByLabelText(/custom slug/i);
    expect(slugInput).not.toBeDisabled();
  });

  it('submits form with correct data', async () => {
    const onSubmit = jest.fn();

    render(
      <AuthContext.Provider value={{ user: mockUser('PRO') }}>
        <LinkForm onSubmit={onSubmit} />
      </AuthContext.Provider>
    );

    fireEvent.change(screen.getByLabelText(/destination url/i), {
      target: { value: 'https://example.com' },
    });

    fireEvent.change(screen.getByLabelText(/custom slug/i), {
      target: { value: 'my-link' },
    });

    fireEvent.click(screen.getByRole('button', { name: /create/i }));

    expect(onSubmit).toHaveBeenCalledWith({
      originalUrl: 'https://example.com',
      customSlug: 'my-link',
      expiresAt: null,
    });
  });
});
```

### Test Coverage Goals

| Area | Target | Priority |
|------|--------|----------|
| Link CRUD | 90% | High |
| Auth middleware | 80% | High |
| Redirect + tracking | 80% | High |
| Stripe webhooks | 70% | Medium |
| Export service | 70% | Medium |
| Frontend forms | 60% | Medium |

---

## 10. Deployment (DigitalOcean)

### App Spec (app.yaml)

```yaml
name: link-shortener
region: nyc
services:
  # Backend API
  - name: api
    github:
      repo: yourusername/link-shortener
      branch: main
      deploy_on_push: true
    source_dir: apps/api
    build_command: npm install && npm run build
    run_command: npm start
    environment_slug: node-js
    instance_count: 1
    instance_size_slug: basic-xxs
    envs:
      - key: DATABASE_URL
        scope: RUN_TIME
        value: ${db.DATABASE_URL}
      - key: AUTH0_DOMAIN
        scope: RUN_TIME
        type: SECRET
      - key: AUTH0_AUDIENCE
        scope: RUN_TIME
        type: SECRET
      - key: STRIPE_SECRET_KEY
        scope: RUN_TIME
        type: SECRET
      - key: STRIPE_WEBHOOK_SECRET
        scope: RUN_TIME
        type: SECRET
      - key: FRONTEND_URL
        scope: RUN_TIME
        value: ${web.PUBLIC_URL}
      - key: BASE_URL
        scope: RUN_TIME
        value: ${api.PUBLIC_URL}

  # Frontend
  - name: web
    github:
      repo: yourusername/link-shortener
      branch: main
      deploy_on_push: true
    source_dir: apps/web
    build_command: npm install && npm run build
    output_dir: dist
    environment_slug: html
    envs:
      - key: VITE_API_URL
        scope: BUILD_TIME
        value: ${api.PUBLIC_URL}
      - key: VITE_AUTH0_DOMAIN
        scope: BUILD_TIME
        type: SECRET
      - key: VITE_AUTH0_CLIENT_ID
        scope: BUILD_TIME
        type: SECRET
      - key: VITE_AUTH0_AUDIENCE
        scope: BUILD_TIME
        type: SECRET

databases:
  - name: db
    engine: PG
    production: false
    cluster_name: link-shortener-db
```

### Deployment Steps

1. Push code to GitHub
2. Create DigitalOcean App → Import from GitHub
3. Configure environment variables
4. Deploy
5. Run migrations: `npx prisma migrate deploy`
6. Update Auth0 callback URLs with production domain
7. Update Stripe webhook URL with production domain

---

## 11. Development Phases

### Phase 1: Foundation (Days 1-3)
- [ ] Initialize monorepo structure
- [ ] Set up Prisma + PostgreSQL (local Docker)
- [ ] Create database schema (with all new fields)
- [ ] Set up Auth0 application
- [ ] Implement auth middleware
- [ ] Basic Express server with health check
- [ ] Set up Jest for API tests

### Phase 2: Core CRUD (Days 4-7)
- [ ] Create link endpoint (with custom slug support)
- [ ] List links endpoint
- [ ] Get single link endpoint
- [ ] Update link endpoint
- [ ] Delete link endpoint
- [ ] Bulk create/delete endpoints
- [ ] Plan limit enforcement
- [ ] Write tests for all endpoints

### Phase 3: Redirect & Analytics (Days 8-10)
- [ ] Redirect endpoint with expiration check
- [ ] Click logging with geoip + UA parsing
- [ ] Click analytics endpoint (aggregated stats)
- [ ] Device/browser/country breakdown
- [ ] QR code generation endpoint

### Phase 4: Pro Features (Days 11-12)
- [ ] API key generation/revocation
- [ ] Public API routes (/v1/*)
- [ ] CSV export (links + clicks)
- [ ] Rate limiting for public API

### Phase 5: Frontend (Days 13-17)
- [ ] React + Vite + Tailwind setup
- [ ] Auth0 integration (login/logout)
- [ ] Dashboard layout
- [ ] Link list page with bulk actions
- [ ] Create/edit link form (with Pro features)
- [ ] Link detail + analytics charts
- [ ] Settings page (billing + API key)
- [ ] Component tests

### Phase 6: Stripe (Days 18-19)
- [ ] Stripe product + price setup
- [ ] Checkout session endpoint
- [ ] Billing portal endpoint
- [ ] Webhook handler
- [ ] Upgrade modal in frontend
- [ ] Plan badge + feature gating

### Phase 7: Polish & Deploy (Days 20-21)
- [ ] Error handling + loading states
- [ ] Empty states
- [ ] Mobile responsive
- [ ] Deploy to DigitalOcean
- [ ] Production Auth0 + Stripe config
- [ ] README with case study
- [ ] Record demo video (optional)

---

## 12. Environment Variables

### Backend (apps/api/.env)

```bash
# Database
DATABASE_URL="postgresql://user:pass@localhost:5432/linkshortener"

# Auth0
AUTH0_DOMAIN="your-tenant.auth0.com"
AUTH0_AUDIENCE="https://api.link-shortener.com"

# Stripe
STRIPE_SECRET_KEY="sk_test_..."
STRIPE_WEBHOOK_SECRET="whsec_..."
STRIPE_PRO_PRICE_ID="price_..."

# App
FRONTEND_URL="http://localhost:5173"
BASE_URL="http://localhost:3000"
PORT=3000
```

### Frontend (apps/web/.env)

```bash
VITE_API_URL="http://localhost:3000"
VITE_AUTH0_DOMAIN="your-tenant.auth0.com"
VITE_AUTH0_CLIENT_ID="your-client-id"
VITE_AUTH0_AUDIENCE="https://api.link-shortener.com"
```

---

## 13. README Case Study Template

Use this structure for your project README to tell a compelling story:

```markdown
# Link Shortener Pro

A production-ready URL shortener with analytics, subscription billing, and developer API.

[Live Demo](https://link-shortener.yourdomain.com) | [API Docs](https://link-shortener.yourdomain.com/docs)

![Dashboard Screenshot](./docs/screenshots/dashboard.png)

## The Problem

Existing link shorteners fall into two camps:
- **Free tools** (bit.ly free tier): Limited analytics, no custom slugs, no API
- **Enterprise tools** ($29+/mo): Overkill for indie hackers and small teams

There's no middle ground for developers who want:
- Detailed click analytics (device, country, referrer)
- Custom branded slugs
- Programmatic API access
- Reasonable pricing

## The Solution

Link Shortener Pro is a freemium SaaS that gives you:

| Feature | Free | Pro ($9/mo) |
|---------|------|-------------|
| Short links | 50 | Unlimited |
| Click analytics | ✅ | ✅ |
| Custom slugs | ❌ | ✅ |
| Link expiration | ❌ | ✅ |
| API access | ❌ | ✅ |
| CSV export | ❌ | ✅ |

## Technical Decisions

### Why Auth0 over NextAuth?
Auth0 handles the hard parts (MFA, social login, email verification) out of the box. For a portfolio project, it demonstrates I can integrate enterprise-grade auth without reinventing the wheel.

### Why denormalized click count?
The `Link.clickCount` field is updated on every click via transaction. This avoids `COUNT(*)` queries on the Click table, which would be O(n) on every dashboard load. Trade-off: slightly more complex write path for O(1) reads.

### Why fire-and-forget click logging?
The redirect endpoint doesn't await the click logging. Users get sub-50ms redirects while analytics are recorded asynchronously. If logging fails, we lose one data point but never block the user.

### Why separate public API?
The `/v1/*` routes use API key auth instead of Auth0 JWT. This lets Pro users integrate programmatically without OAuth flows—essential for CI/CD pipelines and automation.

## Architecture

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   React     │────▶│   Express   │────▶│  PostgreSQL │
│   (Vite)    │     │   (Node)    │     │  (Prisma)   │
└─────────────┘     └─────────────┘     └─────────────┘
       │                   │
       │                   ├──▶ Auth0 (JWT verification)
       │                   ├──▶ Stripe (subscriptions)
       │                   └──▶ GeoIP (country lookup)
       │
       └──▶ Auth0 (PKCE login)
```

## Performance

- Redirect latency: <50ms p95
- Dashboard load: <500ms
- Test coverage: 78%

## Local Development

```bash
# Prerequisites: Node 20+, Docker

# Clone and install
git clone https://github.com/yourusername/link-shortener
cd link-shortener
npm install

# Start database
docker compose up -d

# Run migrations
npm run db:migrate

# Start dev servers
npm run dev
```

## What I Learned

1. **Stripe webhooks are tricky** - The raw body requirement for signature verification caught me. Solution: register webhook route before `express.json()`.

2. **Denormalization is worth it** - Initial "pure" design with `COUNT(*)` was clean but slow. Adding `clickCount` was a 10x improvement.

3. **Feature flags > hard-coding** - The `PLAN_LIMITS` config made it trivial to add new tiers later.

## Tech Stack

- **Frontend:** React, TypeScript, Tailwind CSS, Recharts, React Query
- **Backend:** Node.js, Express, Prisma, PostgreSQL
- **Auth:** Auth0 (PKCE + JWT)
- **Payments:** Stripe (Checkout + Customer Portal + Webhooks)
- **Infrastructure:** DigitalOcean App Platform

## Contact

Built by [Your Name](https://github.com/yourusername)

---

## Quick Reference

### Commands

```bash
npm run dev              # Start all services
npm run test             # Run all tests
npm run db:studio        # Open Prisma Studio
npm run type-check       # TypeScript check
```

### Key Dependencies

**Backend:** express, @prisma/client, stripe, nanoid, geoip-lite, ua-parser-js, qrcode, json2csv

**Frontend:** react, @auth0/auth0-react, @tanstack/react-query, recharts, tailwindcss
```

---

## Notes

- Always verify link ownership before update/delete
- Stripe webhook route BEFORE express.json()
- Use `getAccessTokenSilently()` not localStorage for tokens
- Denormalized `clickCount` avoids COUNT(*) on every page load
- Fire-and-forget click logging keeps redirects fast
- Revoke API key when user downgrades from Pro
- Check link expiration in redirect handler
