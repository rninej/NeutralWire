# Troubleshooting

This guide collects the first checks to try when NeutralWire does not run as expected locally. Keep the full error message if you need to open an issue.

## Dependencies fail to install

- Use the package manager and versions described in the README and `CONTRIBUTING.md`.
- Delete a stale `node_modules` folder only if it was created with a different runtime version, then install again.
- Note the first error in the output. Later errors are often a result of the first one.

## The development server does not start

- Check that the port used by Next.js is not already in use by another process.
- Confirm that your local environment file exists and contains the variable names listed in the setup guide. Never commit real keys or tokens.
- Restart the server after changing environment variables, because running processes do not pick up the new values.

## Firebase data does not load

- Confirm that the Firebase configuration in your environment matches the project you intend to use.
- Check the browser console and the terminal output for permission or network errors.
- Verify that the database rules in `database.rules.json` allow the read you are testing in your own project.
- If `FIREBASE_SERVICE_ACCOUNT` is unset, there is no dedicated missing account message. The code falls back to unauthenticated requests, and a failed read logs `[firebase] read <path> failed: HTTP <status>` in the terminal, so search for that line.

## A page renders but stories are missing

- Check whether the data source for that page returned an empty result or an error.
- Try a hard refresh to rule out a stale cached page.
- Compare the behaviour with the deployed site to see whether the problem is local or affects everyone.

## Tests or lint checks fail

- Run the failing check on its own so the output is easier to read.
- Check whether the failure also happens on a clean checkout of `main`. If it does, mention that in your issue or pull request.

## Still stuck

Open a GitHub issue with your operating system, runtime version, the command you ran, what you expected and the complete error message. Remove API keys, tokens and private data before posting.
