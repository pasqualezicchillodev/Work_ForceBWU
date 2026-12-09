# Contributing to Work_ForceBWU

Thanks for your interest. Bug reports, ideas and pull requests are all welcome.

## Before you start

- For a bug, open an issue with the steps to reproduce it.
- For a new feature or a larger change, open an issue first and describe what you want to do,
  so we can agree on the approach before you write the code.

## Development setup

Follow [Getting started](README.md#getting-started), then install the test dependencies:

```bash
cd backend
pip install -r requirements-dev.txt
```

## Pull requests

- Branch from `develop` and open the pull request against `develop`, not against `main`
  (GitHub proposes `main` by default: change the base branch). `main` receives `develop`
  when a release is ready.
- Every change to application code comes with a test that fails without it.
- Run both test suites before opening the pull request (see [Tests](README.md#tests)).
  The CI runs them again on every pull request.
- If your change makes the README wrong or incomplete (a feature, a command, a file format,
  an AI provider), update the README in the same pull request.
- Add a line to the `Unreleased` section of [CHANGELOG.md](CHANGELOG.md).
- Keep each pull request to one topic.

## Database changes

The app does not create tables by itself. A change to `backend/app/models.py` needs an
Alembic migration in `backend/alembic/versions/`, and existing databases must upgrade
without losing data.

## License

By contributing, you agree that your contributions are licensed under the
[MIT License](LICENSE).
