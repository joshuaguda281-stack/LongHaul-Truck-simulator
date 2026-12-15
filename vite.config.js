import {installConvoy} from './convoy.mjs'

export default {
  server:{allowedHosts:['.e2b.app']},
  plugins:[{name:'convoy',configureServer:installConvoy,configurePreviewServer:installConvoy}]
}
