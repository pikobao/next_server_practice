import { Module } from '@afilmory/framework'

import { StaticWebManifestService } from '../static-web/static-web-manifest.service'
import { PhotoController } from './photo.controller'
import { PhotoBuilderService } from './photo.service'
import { PhotoAssetService } from './photo-asset.service'
import { PhotoStorageService } from './photo-storage.service'

@Module({
  controllers: [PhotoController],
  providers: [PhotoBuilderService, PhotoStorageService, PhotoAssetService, StaticWebManifestService],
})
export class PhotoModule {}
