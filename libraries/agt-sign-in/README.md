# `@agt/agt-sign-in`

Members sign in with their AGT account through AGT IAM. It is off until the Admin turns it on. The app never stores or
logs the AGT password or AGT IAM's token.

An app adds:

- to `server/`: `agtSignInMethod()` to its `signInMethods`, `AGT_SIGN_IN_SCHEMA` to its schema's `libraries`,
  `iamSection()`, `iamSettings()` and `resolveIam()` to its configuration, and `readIamApiKey()` to its context;
- to its strings and error codes: those of `lib/`;
- to its pages: `agtSignIn()` and `agtAccounts()` (`ui/agtAccount.tsx`), and to its dashboard `agtAccountsAdmin` and
  `agtSignInSettingNotes` (`ui/agtSignInAdmin.tsx`);
- to its browser tests: the fake AGT IAM of `testing/`. Tests never contact the real one.

The template's `AGENTS.md` lists the files. The package also goes in the app's `package.json` and `Dockerfile`.
