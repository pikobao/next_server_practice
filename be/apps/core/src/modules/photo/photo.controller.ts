import type { PhotoManifestItem } from '@afilmory/builder'
import { Body, ContextParam, Controller, Delete, Get, Param, Patch, Post, Query } from '@afilmory/framework'
import { BizException, ErrorCode } from 'core/errors'
import type { Context } from 'hono'

import { StaticWebManifestService } from '../static-web/static-web-manifest.service'
import { UpdatePhotoDescriptionDto } from './photo.dto'
import type { PhotoAssetListItem, PhotoAssetSummary } from './photo-asset.service'
import { PhotoAssetService } from './photo-asset.service'

type DeleteAssetsDto = {
  ids: string[]
}

@Controller('photos')
export class PhotoController {
  constructor(
    private readonly photoAssetService: PhotoAssetService,
    private readonly staticWebManifestService: StaticWebManifestService,
  ) {}

  @Get('assets')
  async listAssets(): Promise<PhotoAssetListItem[]> {
    return await this.photoAssetService.listAssets()
  }

  @Get('manifest')
  async getManifest() {
    return await this.staticWebManifestService.getManifest()
  }

  @Get('assets/summary')
  async getSummary(): Promise<PhotoAssetSummary> {
    return await this.photoAssetService.getSummary()
  }

  @Delete('assets')
  async deleteAssets(@Body() body: DeleteAssetsDto) {
    const ids = Array.isArray(body?.ids) ? body.ids : []
    await this.photoAssetService.deleteAssets(ids)
    return { ids, deleted: true }
  }

  @Patch(':photoId/description')
  async updatePhotoDescription(
    @Param('photoId') photoId: string,
    @Body() body: UpdatePhotoDescriptionDto,
  ): Promise<{ photo: PhotoManifestItem }> {
    const { description } = body
    const result = await this.photoAssetService.updatePhotoDescription(photoId, description)

    return {
      photo: result,
    }
  }

  @Post('assets/upload')
  async uploadAssets(@ContextParam() context: Context) {
    const payload = await context.req.parseBody()

    const files: File[] = []
    for (const value of Object.values(payload)) {
      if (value instanceof File) {
        files.push(value)
      } else if (Array.isArray(value)) {
        for (const entry of value) {
          if (entry instanceof File) {
            files.push(entry)
          }
        }
      }
    }

    if (files.length === 0) {
      throw new BizException(ErrorCode.COMMON_BAD_REQUEST, {
        message: '未找到可上传的文件',
      })
    }

    const inputs = await Promise.all(
      files.map(async (file) => ({
        filename: file.name,
        buffer: Buffer.from(await file.arrayBuffer()),
        contentType: file.type || undefined,
      })),
    )

    const assets = await this.photoAssetService.uploadAssets(inputs)
    return { assets }
  }

  @Get('storage-url')
  async getStorageUrl(@Query() query: { key?: string }) {
    const key = query?.key?.trim()
    if (!key) {
      throw new BizException(ErrorCode.COMMON_BAD_REQUEST, { message: '缺少 storage key 参数' })
    }

    const url = await this.photoAssetService.generatePublicUrl(key)
    return { url }
  }
}
