[Deploy template package](./d2b-deploy-pkg-twinit.md) < Back | **Next** > [Test the template](./d4-test.md)

---

# Deploy step 3: Build and run the web client

The detailed checklist (Node, `npm install`, `ipaConfig.js`, `config.js`, `npm run watch`, ports) lives here:

**[Web client and configuration](../web-client-and-configuration.md)**

Summary:

1. Install **Node** (v18 is commonly used with this stack).
2. Run **`npm install`** from the repo root (configure `.npmrc` for private scopes if needed).
3. Set **`applicationId`** and service origins in [`app/ipaCore/ipaConfig.js`](../../../app/ipaCore/ipaConfig.js) and [`app/public/config.js`](../../../app/public/config.js), including **`aisvcServiceOrigin`** if you use AI.
4. Run **`npm run watch`** (or `npm start`) and open the dev server URL (default **8083**).

If you do not yet have node installed you will need to install it for your system.

Node can be installed from [https://nodejs.org/en/download](https://nodejs.org/en/download)

Node version 18 has been tested and certified for this template. Using other versions is not supported and may introduce issues.

## Install the Web Client Dependencies

1. Open a terminal window in the directory to which you copied the template code
2. Run ```npm install```

If you experience authentication issues such as the one in the image below for @dtplatform or @invicara packages when installing dependencies please follow the steps on:

* [twinit.dev](https://twinit.dev/docs/apis/javascript/npm-install) for configuring your .npmrc files
* and in [this knowledgebase article](https://community.digitaltwin-factory.com/knowledgebase-5wzpkylt/post/authentication-errors-installing-twinit-npm-libraries-ySEzOpPtA3uKVfw) to ensure you have correctly configured your system environment variables to work with the template's .npmrc file

![npm-auth-error-image](../../img/npm-auth-error.png)

> **Remember**: While you may be setting up the Quick Model View template on the Twinit Sandbox, when you configure your .npmrc file you must use you [Twinit Production account and credentials](https://api.invicara.com/passportsvc/api/accounts?returnUrl=https://twinit.dev/docs/apis/javascript/npm-install#authenticator).

## Update the Web Client Configuration

Once the web client dependencies have finished installing you'll need to update the web client configuration to specify your application id.

1. Open ```app/ipaCore/ipaConfig.js```
2. Add your application ID to the "applicationId" field
3. Save the file
4. Open ```app/public/config.js```
5. Add your application ID to the "applicationId" field
6. By default the configuration will be configured to use Twinit Sandbox, if you are using a different Twinit instance enter the API URL for that instance in all of the Twinit service fields
7. Save the file

> **Note**: The Twinit environment API URLS you enter in ```config.js``` must match the environment you used when deploying the template through VS Code in the previous deployment steps.

## Enable Telemetry Connection

In order to enable the telemetry connections, you need to update the Telemetry configuration to specify your datasource credentials.

1. Open ```setup/template packages/managerSrc/scripts/Project Maker.js```
2. Add your datasource name to "activeTelemetryProvider"
3. Add your credential details for your datasource to "TELEMETRY_DATASOURCE_PROVIDERS".
Please view the following for in depth details on [datasource configuration](../implementation/data/bms-and-telemetry-datasource-setup.md)

## Run the Web Client Locally

After updating your configurations, you can now run the client locally using a webpack dev server.

1. Open a terminal window in the directory in which you copied the template code
2. Run ```npm run watch```

Webpack will compile the web client and serve it at http://localhost:8083. A browser window will automatically open with the web client loaded after webpack has finished compiling it. In some cases you may need to refresh the browser window to finish loading the client after webpack has completed in he terminal.

If the client is functioning correctly, you will be automatically directed to sign in to Twinit. After signing in, you should see the Project Selection dialog with the "QMV Manager" project you created using VS Code already selected.

![project select maker dialog](../../img/project-select-maker.jpg)

## Next Steps

You have successfully compiled, configured, and run the template web client. In the next step, you will test the web client and template to make sure everything has been deployed correctly.

---

[Deploy template package](./d2b-deploy-pkg-twinit.md) < Back | **Next** > [Test the template](./d4-test.md)
