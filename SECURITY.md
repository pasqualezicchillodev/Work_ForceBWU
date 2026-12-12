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
- When the assistant is enabled, the AI provider you configured receives your chat messages,
  team and plan names, skills, hours and absence dates. Operator names are replaced by
  placeholders (`[OP_12]`) before every request and put back in what you see; the absence
  reason (sick leave included) read from the database is not sent. When a name in your
  message is uncertain (a first name shared by two operators, a lowercase or two-letter
  name, a typo, a name next to another capitalised word such as "Mario Verdi" when only
  Mario Rossi exists), nothing is sent until you say who you mean. A word you mark as "not
  an operator" counts for that message only. Limits: people who are not operators,
  including a new operator you are creating, are not recognised, and neither are lowercase
  typos of a name; a surname in capitals is not questioned when it has up to four letters
  ("Mario RIVA", read as an acronym) or when the whole message is in capitals, so it can be
  sent and taken for another operator with the same first name; a reason you type
  in the chat ("Mario is on sick leave") is sent, without the name. Inside team and plan names only full operator names are replaced: a first name
  or surname alone ("Rossi holidays", "Team Rosa") is sent as it is, because replacing it
  would change the name of the team or plan. This is pseudonymisation, not anonymisation.
