# Run Doc — LedgerNest Preview

## Reproduce uncommitted artifacts

- No `.env` or `.env.local` files are required for basic dev mode.
- No special build artifacts needed; `next dev` handles compilation on demand.

## Install dependencies

```bash
cd "Bank Transactions Tracker"
npm install
```

## Start the dev server

```bash
screen -dmS preview-server /bin/bash -c "cd 'Bank Transactions Tracker' && /opt/homebrew/bin/node node_modules/next/dist/bin/next dev -p 3000"
```

- Server starts on **http://localhost:3000**
- Use `screen -r preview-server` to reattach and see logs.
- Use `screen -S preview-server -X quit` to stop the server.

## Cleanup

```bash
screen -S preview-server -X quit
launchctl remove com.freebuff.preview 2>/dev/null  # if using launchd
```
