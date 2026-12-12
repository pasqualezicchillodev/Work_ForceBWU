# Security policy

## Supported versions

Only the latest release receives fixes.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it privately through
GitHub: open the **Security** tab of this repository and choose **Report a vulnerability**.
You will get an answer within a week.

## Deployment model

Work_ForceBWU is designed to run on your own computer, for one planner at a time:

- There is no login. Anyone who can reach the backend can read and change every plan.
- The backend listens on `localhost` and rejects requests from other hosts and origins.
  Do not expose it on a network or on the internet as it is.
- The AI assistant's API key should be set with the `WORKFORCE_API_KEY` environment variable
  (in the shell or in `backend/.env`), which keeps it out of the database. Never commit
  `.env`. If the variable is not set, the key saved from the Settings page is used: it is
  stored in plain text in `backend/workforce.db`, so anyone who can read that file can read
  the key. Keep the file private and do not commit it. The key is never sent back to the
  browser.
- When the assistant is enabled, the data it reads (plans, operators, absences) is sent to
  the AI provider you configured.
