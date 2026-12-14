# cp.iitr | Career Preparation at IIT Roorkee

A student-led platform for IIT Roorkee internship and placement preparation. Students can browse company information, share interview and online assessment questions, and learn from their peers.

## Features

- **Sign-in** - Use your IIT Roorkee Google or Channel-i account
- **Prep tracks** - Switch between Internships and Placements. New questions use the active track, and earlier questions remain browsable under All questions.
- **Access Control** - Superadmins choose which departments can log in, plus per-email allow/block lists
- **Add Questions** - Share interview/OA questions with company, result, and suggestions
- **Search & Filter** - Search by company, branch, name, question text, and more
- **Sort Options** - Sort by year, company, student name, date added
- **Company Management** - Auto-complete company search with logo uploads
- **Dark/Light Mode** - IITR branded theme with toggle
- **Admin Panel** - Super admin can manage users and add questions for any student

## Tech Stack

- **Frontend**: React 19 + Vite
- **Backend**: Express.js 5
- **Database**: MongoDB
- **Authentication**: IIT Roorkee Google Sign-In and Channel-i OAuth
- **File Storage**: Cloudinary
- **Styling**: Vanilla CSS with CSS Variables

## Getting Started

### Prerequisites

- Node.js 22.12+ (22.x)
- MongoDB (local or Atlas)
- Google OAuth client ID (see [Google Sign-In setup](#google-sign-in-setup))
- Cloudinary account

### Installation

1. Clone the repository:
```bash
git clone <repo-url>
cd Intern_Questions
```

2. Install dependencies:
```bash
# Backend
cd server
npm install

# Frontend
cd ../client
npm install
```

3. Set up environment variables:

**Server (.env)**
```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/Intern-App
JWT_SECRET=your-super-secret-jwt-key
JWT_EXPIRES_IN=7d
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
IMGBB_API_KEY=your-imgbb-key
CLIENT_URL=http://localhost:5173
SUPER_ADMIN_EMAILS=name_x@cs.iitr.ac.in
```

**Client (.env)**
```env
VITE_API_URL=http://localhost:5000/api
VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
```

4. Seed the database with companies:
```bash
cd server
npm run seed
```

5. Start the development servers:
```bash
# Backend (from /server)
npm run dev

# Frontend (from /client)
npm run dev
```

## Google Sign-In Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project
   (add other maintainers under **IAM & Admin → IAM** so the setup isn't tied to one person).
2. **APIs & Services → OAuth consent screen**: choose **External**, fill in the app name and
   support email, keep only the default scopes (`openid`, `email`, `profile`), then
   **Publish app** (moves it from Testing to In production; no Google review is needed for
   these scopes).
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized JavaScript origins: `https://intern-at-iitr.vercel.app`, `http://localhost:5173`, `http://localhost`
   - No redirect URIs needed
4. Put the client ID in `GOOGLE_CLIENT_ID` (server) and `VITE_GOOGLE_CLIENT_ID` (client).

Only verified Google accounts on `iitr.ac.in` or a department subdomain
(e.g. `name@cs.iitr.ac.in`) can log in. The department is read from that subdomain.
Superadmins manage access rules in **Admin Panel → Access Control**.

## Channel-i OAuth Setup

Set `CHANNELI_CLIENT_ID`, `CHANNELI_CLIENT_SECRET`, and `CHANNELI_REDIRECT_URI` on the server. Register the exact callback URI with Channel-i. New registrations can use `/api/auth/channeli/callback` on the API host. Existing registrations using `/api/auth/callback` can keep that URI. On Vercel, use `VITE_API_URL=/api` so the browser can use the Channel-i session on the site origin.

Off campus, students should connect to the IITR VPN with Cisco AnyConnect before choosing Channel-i. Verify from the deployed backend that it can reach Channel-i's token and user profile endpoints. [IITR VPN guide](https://www.iitr.ac.in/support/faq/userguide/How_to_connect_VPN.pdf)

Sign-in matches the existing account using the institute email and Channel-i enrollment number. Resolve conflicting identities with the site admins. Existing Google-migrated databases are ready for the dual-provider code. For a database that predates Google sign-in, the original normalization script is `server/scripts/migrateToGoogleAuth.js`.

## Project Structure

```
├── client/                    # React Frontend
│   ├── src/
│   │   ├── components/        # Reusable UI components
│   │   ├── context/           # Auth & Theme context
│   │   ├── pages/             # Page components
│   │   ├── services/          # API service
│   │   └── styles/            # Global CSS
│   └── ...
├── server/                    # Express Backend
│   ├── config/                # DB, Cloudinary, Redis config
│   ├── controllers/           # Route handlers
│   ├── middleware/            # Auth middleware
│   ├── models/                # MongoDB schemas
│   ├── routes/                # API routes
│   └── utils/                 # Seed script
└── README.md
```

## API Endpoints

### Auth
- `POST /api/auth/google` - Log in with a Google ID token
- `GET /api/auth/channeli/start` - Start Channel-i sign-in
- `GET /api/auth/channeli/callback` - Complete Channel-i sign-in and start a session
- `GET /api/auth/me` - Get current user
- `POST /api/auth/logout` - Logout

### Companies
- `GET /api/companies` - List companies (with search)
- `POST /api/companies` - Create company (with logo)
- `PUT /api/companies/:id/logo` - Update company logo

### Questions
- `GET /api/questions` - List questions (with search, filters, sort, pagination)
- `GET /api/questions/:id` - Get single question
- `GET /api/questions/my` - Get current user's questions
- `POST /api/questions` - Create question
- `PUT /api/questions/:id` - Update own question
- `DELETE /api/questions/:id` - Delete own question

### Admin
- `GET /api/admin/users` - List users
- `PUT /api/admin/users/:id/role` - Update user role
- `POST /api/admin/questions` - Add question for any user
- `GET /api/admin/stats` - Dashboard stats

## Performance checks

From server, run `npm run benchmark:questions` on Node 22. This uses a disposable MongoDB instance with 1,500 synthetic questions and 100 employers. It compares full and compact listings for ordinary browsing and search. The table reports handler latency after warm-up and response sizes before and after compression. These timings exclude network latency, authentication and serverless startup.

Dashboard and listing requests use `GET /api/questions?view=preview`. The compact response replaces question HTML and suggestions with plain text in `previewText`. Omit the parameter to keep the original response. Existing questions work immediately. New and edited questions save preview text automatically.

To precompute old previews, run `npm run preview:backfill` from server to inspect the count using the configured database. After testing on staging and verifying a backup, `npm run preview:backfill -- --apply` fills missing previews only. Reruns skip completed rows. The operation preserves source content and timestamps. Deploy the backend before applying the backfill.

For a browser comparison, build the client in production mode and measure a fresh login and dashboard with the Network panel. Include the route chunks loaded before the dashboard renders. Then switch tracks twice and return to the same filter and page. Fresh results should be reused. Check account changes and edits with the cache enabled. Compare cold and warm function latency separately before moving the API or database.

## Deployment

Use the repository root for Vercel. The root vercel.json routes the frontend and API on the same origin.

1. Install with npm ci in client and server on Node 22. Run npm test in both directories, then npm run lint and npm run build in client.
2. Run npm run test:release in server. It downloads MongoDB on first use, runs against temporary databases and simulates the identity providers.
3. Supply the production variables from both .env.example files in the deployment environment. Run npm run check:production in server with those variables exported. It checks the supplied environment only. Use /api for VITE_API_URL.
4. Verify Google and Channel-i on a staging deployment with registered redirect URLs. Check Redis connectivity, an image upload, student submissions and admin access. Review existing privileged accounts. Google sign-in binds a verified institutional email to the Google subject. Joining-year restrictions require enrollment verified through Channel-i or a superadmin. Legacy users may need to sign in through Channel-i.
5. Pause writes, run npm run backup:release in server with the intended database settings and check the counts before promotion. Keep the previous deployment available for rollback. Follow the [backup guide](docs/BACKUP_SETUP.md).
6. Verify /api/health and both login methods after deployment. Check the first scheduled backups in the superadmin backup list.

## License

MIT - Made with ❤️ for IIT Roorkee students
