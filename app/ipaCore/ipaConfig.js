const ipaConfig = {
   appName: "Model Quick View",
   configUserType: "quick-view",
   applicationId: '11c59c7d-8dec-4bf0-8ead-0788124d5798',
   scriptPlugins: [],
   css: [],
   redux: {
      slices: [
         { name: 'alerts', file: 'alerts' },
         { name: 'tickets', file: 'tickets' },
         { name: 'notifications', file: 'notifications' },
      ]
   },
   components: {
      dashboard: [],
      entityData: [],
      entityAction: []
   }
}

   export default ipaConfig