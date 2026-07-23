[General introduction](../implementation/general-intro.md) < Back | **Next** > [Deploy template package to Twinit](./d2b-deploy-pkg-twinit.md)

---

# Deploy step 1: Gather information and check Twinit access

> Read the [general introduction](../implementation/general-intro.md) first.

You will need:

* The **Twinit instance** you are targeting (sandbox vs production or private) and its **API base URL**
* Your Twinit **Application ID**
* Membership in **Application Developer** or **Owner** (or equivalent) for that application
* The Twinit **VS Code extension** installed and signed in to the same application

## Common Twinit API bases

| Environment | API URL |
|-------------|---------|
| Twinit Sandbox | `https://sandbox-api.invicara.com` |
| Twinit Production | `https://api.invicara.com` |

Self-managed stacks use URLs provided by your operator. You will paste the matching origin into [`app/public/config.js`](../../../app/public/config.js) for every `*ServiceOrigin` field (and keep them consistent with where you deployed the template).

## Application ID

Obtain the Application ID from your organization’s Twinit owner or from the Twinit console (application settings). Use the same value in `ipaConfig.js` and `config.js`. If you are blocked, contact [Twinit Developer Support](https://developer-support.twinit.com/support/home).

## npm registry access

For `@dtplatform` and `@invicara` packages, configure `.npmrc` and credentials per [twinit.dev — npm install](https://twinit.dev/docs/apis/javascript/npm-install) and your team’s knowledge base articles.

---

[General introduction](../implementation/general-intro.md) < Back | **Next** > [Deploy template package to Twinit](./d2b-deploy-pkg-twinit.md)
