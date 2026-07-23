import React, { useState, useContext } from 'react'

import { ScriptHelper } from '@invicara/ipa-core/modules/IpaUtils'

import { ConfigContext } from '../projectMakerView'

import './ProjectCreate.scss'

// The AIA_CHART_MCP_AUTH secret is built from a Twinit API key. The key MUST
// be assigned to the Application namespace this project will live under when
// you generate it (a key scoped to an unrelated namespace will let setup finish
// but every chart/predictive widget will fail at conversation time). The key
// is reusable for every project under that application — the resulting
// "Basic <base64(id:secret)>" value is stored PER PROJECT in the new project's
// own namespace, which Project Maker handles by uploading it via
// _uploadMcpAuthSecret. The UI base64-encodes the ID + Secret into the Basic
// header here so operators never touch a terminal. See AIA AI Service Guide
// chapter 12.

// Console App API Keys pages — deep-linked to the Authenticator & Access tab.
const _API_KEY_URL_SANDBOX = 'https://sandbox-api.invicara.com/passportsvc/api/accounts#authenticator'
const _API_KEY_URL_PRODUCTION = 'https://api.invicara.com/passportsvc/api/accounts?continue#authenticator'
const _OPENAI_KEY_URL = 'https://platform.openai.com/api-keys'

const ProjectCreate = ({
      onCreate // a call back for when a nw project is finished being created
   }) => {

   const { projectCreateScript } = useContext(ConfigContext)

   const [ creating, setCreating ] = useState(false)
   const [ createProgress, setCreateProgress ] = useState([])
   const [ progressError, setProgressError ] = useState()
   const [ newProjectName, setNewProjectName ] = useState('')

   // Per-project OpenAI key uploaded as Twinit Secret OPENAI_API_KEY by
   // Project Maker.mjs STEP 26. Required at create — the AI agents cannot
   // respond without it. (Recovery path for existing projects:
   // Project Maker > uploadOpenAiSecret + completeAiSetup.)
   const [ openAiApiKey, setOpenAiApiKey ] = useState('')

   // Per-project AIA_CHART_MCP_AUTH header uploaded into the new project's
   // namespace by Project Maker.mjs STEP 26b. Built from a Twinit API Key
   // ID + Secret (base64-encoded into "Basic <base64(id:secret)>" below).
   // Required at create — the chart/predictive MCP widgets cannot authenticate
   // without it. (Recovery path for existing projects: Project Maker >
   // uploadMcpAuthSecret + completeAiSetup.)
   const [ mcpApiKeyId, setMcpApiKeyId ] = useState('')
   const [ mcpApiKeySecret, setMcpApiKeySecret ] = useState('')

   const handleChange = (type, value) => {
      if (type === 'name') {
         setNewProjectName(value)
      } else if (type === 'apikey') {
         setOpenAiApiKey(value)
      } else if (type === 'mcpid') {
         setMcpApiKeyId(value)
      } else if (type === 'mcpsecret') {
         setMcpApiKeySecret(value)
      }
   }

   // True when both Twinit API Key ID + Secret are present, so we can build
   // the AIA_CHART_MCP_AUTH "Basic" header.
   const mcpAuthSatisfied = () => {
      return !!(mcpApiKeyId.trim() && mcpApiKeySecret.trim())
   }

   // Build the AIA_CHART_MCP_AUTH header from the API Key ID + Secret. HTTP
   // Basic auth is base64(id:secret); btoa is ASCII-only, which Twinit keys
   // are. Returns undefined if either field is empty (gated by mcpAuthSatisfied
   // before submit, so this only fires defensively).
   const buildMcpAuthHeader = () => {
      const id = mcpApiKeyId.trim()
      const secret = mcpApiKeySecret.trim()
      if (id && secret) return 'Basic ' + btoa(`${id}:${secret}`)
      return undefined
   }

   // Required-field gate for the Create button. Returns the list of missing
   // fields (empty array when everything is filled) so we can show a hint.
   const getMissingRequiredFields = () => {
      const missing = []
      if (!newProjectName.trim()) missing.push('Project name')
      if (!openAiApiKey.trim()) missing.push('OpenAI API Key')
      if (!mcpAuthSatisfied()) missing.push('Twinit API Key ID + Secret')
      return missing
   }

   const missingRequired = getMissingRequiredFields()
   const canCreate = !!projectCreateScript && !creating && missingRequired.length === 0

   // create a new project
   const createProject = async () => {

      setCreating(true)
      setCreateProgress([])
      setProgressError(null)

      try {

         // run the script to create a new project passing the new project name for
         // both the new project's name and description, plus the OpenAI key and
         // MCP auth header (each uploaded as a per-project secret by Project Maker
         // before AIA setup runs)
         let result = await ScriptHelper.executeScript(projectCreateScript, {
            projName: newProjectName,
            projDesc: newProjectName,
            openAiApiKey: openAiApiKey.trim() || undefined,
            mcpAuthHeader: buildMcpAuthHeader()
         }, null, null, handleProgress)

         // once the script completes add the script's final result to the progress log
         handleProgress(result)
         setNewProjectName('')
         setOpenAiApiKey('')
         setMcpApiKeyId('')
         setMcpApiKeySecret('')

      } catch (error) {

         handleProgress('ERROR')
         setProgressError(error)

      }

      setCreating(false)

      // notify the parent page that a new project has been created
      if (onCreate) onCreate()

   }

   // as the projectCreateScript runs add any progess it returns
   // to the progress log to display in the UI
   const handleProgress = (update) => {

      setCreateProgress(prevProg => [...prevProg, update])

   }

   return <div className='projectmake-admin'>

      <div className='projectmake-card'>

         <div className='pmf-header'>
            <div className='pmf-title-row'>
               <span className='pmf-title'>Create a new project</span>
            </div>
         </div>


         <div className='pmf-field'>
            <div className='pmf-label-row'>
               <span className='pmf-label'>Project name <span className='pmf-required'>required</span></span>
            </div>
            <input type='text'
               className='pmf-input'
               value={newProjectName}
               onChange={(e) => handleChange('name', e.target.value)}
               placeholder='e.g. AIA Production Demo'
               disabled={!projectCreateScript || creating}>
            </input>
            <p className='pmf-help'>
               Must be unique &mdash; two projects can&apos;t share the same name.
            </p>
         </div>

         <div className='pmf-field'>
            <div className='pmf-label-row'>
               <span className='pmf-label'>OpenAI API Key <span className='pmf-required'>required</span></span>
               <a className='pmf-link'
                  href={_OPENAI_KEY_URL}
                  target='_blank'
                  rel='noopener noreferrer'>
                  <i className='fas fa-external-link-alt'></i>
                  Get from OpenAI
               </a>
            </div>
            <input type='password'
               className='pmf-input'
               value={openAiApiKey}
               onChange={(e) => handleChange('apikey', e.target.value)}
               placeholder='sk-...'
               disabled={!projectCreateScript || creating}
               autoComplete='off'>
            </input>

         </div>
  
         <div className='pmf-field'>
 
            <div className='pmf-label-row'>
               <span className='pmf-label'>Twinit API Key for MCP Tools <span className='pmf-required'>required</span></span>
          
            </div>
            <div className='aia-warn'>
               <i className='fas fa-exclamation-triangle aia-warn-icon mt-3'></i>
               <div className='aia-warn-body'>
                  <strong>Pick the right environment and namespace at API Key generation.</strong>
                  {' '}Sandbox and Production are isolated environments &mdash; generate the key in
                  the <em>same environment</em> as this project and in the API Key creation modal, the
                  {' '}<em>Namespace</em> dropdown must be set to the <strong>Application namespace</strong>{' '}
                  this project belongs to.
               </div>
            </div>
            <div className='pmf-label-row'>
               <a className='aia-key-btn'
                  href={_API_KEY_URL_SANDBOX}
                  target='_blank'
                  rel='noopener noreferrer'>
                  <i className='fas fa-external-link-alt'></i>
                  Generate Sandbox API Key
               </a>
               <a className='aia-key-btn'
                  href={_API_KEY_URL_PRODUCTION}
                  target='_blank'
                  rel='noopener noreferrer'>
                  <i className='fas fa-external-link-alt'></i>
                  Generate Production API Key
               </a>
            </div>

       
            <p className='pmf-help'>
               Paste the <strong>ID</strong> and <strong>Secret</strong> of the API key you just generated &mdash;
               Project Maker base64-encodes them into the <code>Basic</code> auth header and stores it as
               the <code>AIA_CHART_MCP_AUTH</code> secret in this project&apos;s own namespace. The chart and
               predictive widgets authenticate their MCP tools with that secret.
            </p>
            <input type='text'
               className='pmf-input'
               value={mcpApiKeyId}
               onChange={(e) => handleChange('mcpid', e.target.value)}
               placeholder='Twinit API Key ID'
               disabled={!projectCreateScript || creating}
               autoComplete='off'>
            </input>
            <input type='password'
               className='pmf-input'
               value={mcpApiKeySecret}
               onChange={(e) => handleChange('mcpsecret', e.target.value)}
               placeholder='Twinit API Key Secret'
               disabled={!projectCreateScript || creating}
               autoComplete='off'>
            </input>
         </div>

         <div className='pmf-footer'>
            <div className='pmf-footer-hint'>
               {!projectCreateScript &&
                  <span className='config-script-missing-warning'>Project Creation Script configuration is missing.</span>}
               {!canCreate && !creating && projectCreateScript && missingRequired.length > 0 &&
                  <span className='create-btn-disabled-hint'>
                     <i className='fas fa-info-circle'></i> Fill in to enable: {missingRequired.join(', ')}
                  </span>}
            </div>
            <div className='pmf-footer-action'>
               {canCreate && <div className='create-btn' onClick={createProject}>Create Project</div>}
               {creating && <div className='create-btn-disabled'><i className="fas fa-spinner fa-spin"></i></div>}
               {!canCreate && !creating && projectCreateScript &&
                  <div className='create-btn-disabled' aria-disabled='true'>Create Project</div>}
            </div>
         </div>

      </div>

      {progressError && <div className='create-error'>
         <i className="fas fa-exclamation-triangle"></i> {progressError}
      </div>}
      {!!createProgress.length && <ul>
         {createProgress.map((txt, i) => <li key={i}>{txt}</li>)}
      </ul>}
   </div>

}

export default ProjectCreate
