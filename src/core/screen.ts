// Browser screen, Altspace space-page screen, second screens, resolution preferences,
// and browser messaging.

export {
  setupBrowserElement,
  browserUrl,
  removeBrowser,
  keepBrowser,
  dropSpareBrowser,
  createBrowser,
  buildBrowser,
  addScreenShape
} from './screen-browser';
export {
  runBrowserActions,
  setBrowserUrl,
  sendPreviewToPage,
  onBrowserMessage,
  clickBrowser,
  setScreenInteraction,
  recieveBrowserMessage,
  sendBrowserMessage
} from './screen-messages';
export {
  restSpacePage,
  spaceScreenSetting,
  spacePageIs,
  requestSpacePageSize,
  setSpacePageSize,
  claimSpaceSurface,
  releaseSpaceSurface,
  logSpaceScreenCover,
  playerPageOrigin,
  spaceScreenUrl,
  buildSpaceScreen,
  postToSpaceScreen,
  onSpaceScreenMessage
} from './screen-space-page';
export {
  secondScreenTexture,
  browserTextureReady,
  repointSecondScreens,
  secondScreenLoadingUrl,
  findSecondScreens,
  askMaterialTextures,
  secondScreenSummary,
  syncSecondScreens,
  releaseSecondScreens
} from './second-screens';
export {
  clampResolution,
  defaultResolution,
  isStandaloneDevice,
  isStandaloneHeadset,
  viewerMaxResolution,
  screenResolutionChoices,
  screenResolution,
  screenPageSize,
  browserScale,
  loadResolutionPref,
  setScreenResolution,
  applyScreenResolution
} from './screen-resolution';
