import { IafItemSvc, IafProj } from '@dtplatform/platform-api'
import { IafScriptEngine } from '@dtplatform/iaf-script-engine'

// Dashboard collection configuration
const DASHBOARD_COLLECTION_CONFIG = {
    _userType: 'aia_dashboard',
    _kind: 'collection'
}

/**
 * Gets the current project context with _namespaces.
 * 
 * @returns {Promise<Object>} The context object containing _namespaces
 */
const getProjectContext = async () => {
    const project = await IafProj.getCurrent()
    return { _namespaces: project._namespaces }
}

/**
 * Gets or creates the Dashboard collection.
 * Checks if a Dashboard collection exists, if not creates one using createOrRecreateCollection.
 * 
 * @returns {Promise<Object>} The Dashboard collection
 */
export const getOrCreateDashboardCollection = async () => {
    try {
        const existingCollections = await IafItemSvc.getNamedUserItems({
            query: { 
                _userType: DASHBOARD_COLLECTION_CONFIG._userType, 
                _kind: DASHBOARD_COLLECTION_CONFIG._kind 
            }
        })

        if (existingCollections._total > 0) {
            console.log('Dashboard collection found')
            return existingCollections._list[0]
        }
        
        const ctx = await getProjectContext()
        
        const dashboardCollection = await IafScriptEngine.createOrRecreateCollection({
            _name: 'Dashboard Collection',
            _shortName: 'dashboard_coll',
            _description: 'Named User Collection to store user dashboards',
            _namespaces: ctx._namespaces,
            _userType: DASHBOARD_COLLECTION_CONFIG._userType
        })

        return dashboardCollection

    } catch (error) {
        console.error('ERROR: Getting or creating Dashboard collection')
        console.error(error)
        throw error
    }
}

/**
 * Saves a new Dashboard to the Dashboard collection.
 * The dashboard will be associated with the current user via _createdById in metadata.
 * 
 * @param {Object} dashboard - The dashboard object to save (must contain at least { name: string })
 * @returns {Promise<Object>} The created dashboard item
 */
export const saveDashboard = async (dashboard) => {
    try {
        const dashboardCollection = await getOrCreateDashboardCollection()

        const dashboardItem = {
            name: dashboard.name,
            widgets: dashboard.widgets || [],
            createdAt: new Date().toISOString(),
            ...dashboard
        }

        const createdDashboard = await IafItemSvc.createRelatedItems(
            dashboardCollection._userItemId, 
            [dashboardItem]
        )

        return createdDashboard._list?.[0] || createdDashboard

    } catch (error) {
        console.error('ERROR: Saving dashboard')
        console.error(error)
        throw error
    }
}

/**
 * Gets all dashboards created by the current user.
 * Users can only view dashboards they have created.
 * 
 * @param {string} currentUserId - The ID of the current authenticated user
 * @returns {Promise<Array>} Array of dashboard items created by the current user
 */
export const getUserDashboards = async (currentUserId) => {
    try {
        const existingCollections = await IafItemSvc.getNamedUserItems({
            query: { 
                _userType: DASHBOARD_COLLECTION_CONFIG._userType, 
                _kind: DASHBOARD_COLLECTION_CONFIG._kind 
            }
        })

        if (existingCollections._total === 0) {
            console.log('No Dashboard collection found')
            return []
        }

        const dashboardCollection = existingCollections._list[0]

        const dashboards = await IafItemSvc.getRelatedItems(
            dashboardCollection._userItemId,
            { 
                query: { 
                    '_metadata._createdById': currentUserId 
                } 
            },
            null,
            { page: { getAllItems: true } }
        )

        console.log(`Found ${dashboards._total} dashboards for user ${currentUserId}`)
        return dashboards._list || []

    } catch (error) {
        console.error('ERROR: Getting user dashboards')
        console.error(error)
        return []
    }
}

/**
 * Searches for dashboards by name.
 * Only searches dashboards created by the current user.
 * 
 * @param {string} currentUserId - The ID of the current authenticated user
 * @param {string} searchTerm - The search term to match against dashboard names
 * @returns {Promise<Array>} Array of matching dashboard items
 */
export const searchDashboardsByName = async (currentUserId, searchTerm) => {
    try {
        const existingCollections = await IafItemSvc.getNamedUserItems({
            query: { 
                _userType: DASHBOARD_COLLECTION_CONFIG._userType, 
                _kind: DASHBOARD_COLLECTION_CONFIG._kind 
            }
        })

        if (existingCollections._total === 0) {
            console.log('No Dashboard collection found')
            return []
        }

        const dashboardCollection = existingCollections._list[0]

        const dashboards = await IafItemSvc.getRelatedItems(
            dashboardCollection._userItemId,
            { 
                query: { 
                    '_metadata._createdById': currentUserId,
                    'name': { $regex: searchTerm, $options: 'i' }
                } 
            },
            null,
            { page: { getAllItems: true } }
        )

        console.log(`Found ${dashboards._total} dashboards matching "${searchTerm}" for user ${currentUserId}`)
        return dashboards._list || []

    } catch (error) {
        console.error('ERROR: Searching dashboards by name')
        console.error(error)
        return []
    }
}

/**
 * Updates an existing dashboard.
 * 
 * @param {Object} dashboard - The dashboard object to update (must contain _id)
 * @returns {Promise<Object>} The updated dashboard item
 */
export const updateDashboard = async (dashboard) => {
    try {
        const existingCollections = await IafItemSvc.getNamedUserItems({
            query: { 
                _userType: DASHBOARD_COLLECTION_CONFIG._userType, 
                _kind: DASHBOARD_COLLECTION_CONFIG._kind 
            }
        })

        if (existingCollections._total === 0) {
            throw new Error('Dashboard collection not found')
        }

        const dashboardCollection = existingCollections._list[0]
        const updatedDashboard = await IafItemSvc.updateRelatedItem(
            dashboardCollection._userItemId,
            dashboard._id,
            {
                ...dashboard,
                updatedAt: new Date().toISOString()
            }
        )

        return updatedDashboard

    } catch (error) {
        console.error('Adam updateDashboard - ERROR: Updating dashboard')
        console.error(error)
        throw error
    }
}

/**
 * Deletes a dashboard by ID.
 * 
 * @param {string} dashboardId - The ID of the dashboard to delete
 * @returns {Promise<boolean>} True if deletion was successful
 */
export const deleteDashboard = async (dashboardId) => {
    try {
        const existingCollections = await IafItemSvc.getNamedUserItems({
            query: { 
                _userType: DASHBOARD_COLLECTION_CONFIG._userType, 
                _kind: DASHBOARD_COLLECTION_CONFIG._kind 
            }
        })

        if (existingCollections._total === 0) {
            throw new Error('Dashboard collection not found')
        }

        const dashboardCollection = existingCollections._list[0]

        await IafItemSvc.deleteRelatedItem(
            dashboardCollection._userItemId,
            dashboardId
        )
        return true

    } catch (error) {
        console.error('ERROR: Deleting dashboard')
        console.error(error)
        throw error
    }
}

