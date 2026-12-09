# ChefKix Scripts

Utility scripts for project maintenance and health checks.

## Available Scripts

### `health-check.ps1` (PowerShell)

Comprehensive pre-deployment health check that verifies:

- ✅ Dependencies installed (node_modules)
- ✅ Old `[username]` route deleted
- ✅ New `[userId]` route exists
- ✅ No console.log in production code
- ✅ TypeScript compilation succeeds
- ✅ Environment variables configured
- ✅ Package scripts configured

**Usage**:

```powershell
.\scripts\health-check.ps1
```

**Expected Output** (when passing):

```
🔍 ChefKix Frontend Health Check
=================================

📦 Checking dependencies...
✅ Dependencies installed

📁 Verifying route cleanup...
✅ Old [username] route deleted

📁 Verifying new route...
✅ New [userId] route exists

🔍 Scanning for console.log...
✅ No console.log found in production code

🔨 Running TypeScript check...
✅ TypeScript compilation successful

🔐 Checking environment...
✅ .env.local exists

📜 Verifying package scripts...
✅ Build scripts configured

=================================
🎉 Health Check PASSED
   Project is ready for integration testing

Next steps:
  1. Start backend: cd ../chefkix-infrastructure && .\dev.bat
  2. Start frontend: npm run dev
  3. Test critical flows (see SESSION_SUMMARY_2024-11-05.md)
=================================
```

## Adding New Scripts

1. Create script file in this directory
2. Make it executable (if bash): `chmod +x script-name.sh`
3. Document it in this README
4. Add usage examples

## Script Conventions

- Use `.ps1` for PowerShell scripts (Windows-friendly)
- Use `.sh` for Bash scripts (Unix-friendly)
- Include help text at the top of each script
- Use color-coded output for clarity
- Exit with non-zero code on errors
## Cook Now profile-to-filter regression (L-02)

This opt-in test runs the real Next.js proxy and FastAPI substitution route with fixed fixtures for the identity service’s `/auth/me` response and the provider HTTP response. It requires no staging account, API key, model call, or live services. The route uses the actual signed rate-limit subject and actual policy filter.

From a clean frontend checkout, install its locked dependencies (`npm ci`). In a separate clean AI-service checkout at commit `079f6d659dc84ac28dabc2ea770361bf7a07a769`, use a Python environment with `python -m pip install -r requirements.txt` (AI CI uses Python 3.11). Keep that environment’s `python`, Git, and Node on PATH. In PowerShell, from the frontend root:

```powershell
$env:CHEFKIX_L02_AI_CHECKOUT = '../chefkix-ai-service'
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath 'src/app/api/v1/[...aiPath]/__tests__/route.test.ts' -t 'bridges Cook Now wire'
Remove-Item Env:CHEFKIX_L02_AI_CHECKOUT
```

For POSIX shells, set `CHEFKIX_L02_AI_CHECKOUT=../chefkix-ai-service` immediately before the same `node` command, using the actual relative path if the checkouts are not siblings. Without that variable the cross-runtime test is skipped.

Expected: the same candidate reaches the filter once per request. The saved milk profile yields `1 → 0` and `bounded_ingredient_policy`, not model abstention; an explicitly empty saved profile yields `1 → 1`. The browser’s conflicting flags win in neither case. This verifies the route contract, not live sign-in, model behavior, or culinary safety.
