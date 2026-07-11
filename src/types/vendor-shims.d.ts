// Ambient declarations for modules that ship no types and whose @types packages are not
// currently installable in this environment (npm registry access is unreliable; see
// docs/PRE_DEVELOPMENT_AUDIT.md A-3).
//
// TEMPORARY (P-0.2): these make the modules `any`, which unblocks `check-types`. Replace with
// proper types when registry access is stable:
//   - react-dom/client  -> add devDependency @types/react-dom@^18
//   - react-router-dom  -> add devDependency @types/react-router-dom@^4 (matches v4 in use)
//   - redux-form        -> add devDependency @types/redux-form@^8
// react-router-dom usage is also reworked in T1 (Library + Editor/:id routing).

declare module "react-dom/client";
declare module "react-router-dom";
declare module "redux-form";
