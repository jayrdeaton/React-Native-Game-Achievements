// @rific/core's entry imports react-native for its window hooks and Back button, none of which this package uses:
// createSettingsSlice is all it takes from there. Enough for that entry to load.
export const BackHandler = { addEventListener: () => ({ remove: () => undefined }) }
export const Platform = { OS: 'ios' }
export const useWindowDimensions = () => ({ fontScale: 1, height: 0, scale: 1, width: 0 })
