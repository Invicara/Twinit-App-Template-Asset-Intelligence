[Gather information](./d1-gather.md) < Back | **Next** > [Build and run the web client](./d3-webclient.md)

---

# Deploy step 2: Use a template package to deploy to Twinit

> Use the Twinit VS Code extension version required by your organization (template package deploy needs a current extension).

You will:

1. Clone this repository locally.
2. Build a **zip** of the template package source under [`setup/template packages/managerSrc`](../../../setup/template%20packages/managerSrc) so **`manifest.json` is at the root of the zip** (see [Template packages](../template-packages.md)).
3. Sign in to your **application** in the Twinit extension.
4. Create a **manager** project (name/short name your team agrees on, e.g. “QMV Manager”).
5. Right-click the project → **Deploy Template to Project** → select the zip.
6. Ensure your **manager** user group has the **QuickViewManagerConfig** (or equivalent) associated, and that you can open the web client and reach **Project Maker**.

What you are deploying is the **ability to create and update child projects**, not the child projects themselves. Child projects are created from the Project Maker UI after the web client is running.

Screenshots of the IDE during deploy match the flow described in the **Quick Model View** template documentation if you need a visual reference.

**Alternative:** [Manual deploy](./d2a-deploy-man-twinit.md) (upload scripts and configs without a zip) is possible but more error-prone; prefer the package when you can.

---

[Gather information](./d1-gather.md) < Back | **Next** > [Build and run the web client](./d3-webclient.md)
