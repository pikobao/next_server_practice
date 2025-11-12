import { Button, Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@afilmory/ui'
import { useAtom, useSetAtom } from 'jotai'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { gallerySettingAtom, isCommandPaletteOpenAtom } from '~/atoms/app'
import { injectConfig } from '~/config'

import { ResponsiveActionButton } from './components/ActionButton'
import { ManagePanel } from './panels/ManagePanel'
import { ViewPanel } from './panels/ViewPanel'

export const ActionGroup = () => {
  const { t } = useTranslation()
  const [gallerySetting] = useAtom(gallerySettingAtom)
  const setCommandPaletteOpen = useSetAtom(isCommandPaletteOpenAtom)
  const navigate = useNavigate()
  const [manageOpen, setManageOpen] = useState(false)

  // 计算视图设置是否有自定义配置
  const hasViewCustomization = gallerySetting.columns !== 'auto' || gallerySetting.sortOrder !== 'desc'

  // 计算过滤器数量
  const filterCount =
    gallerySetting.selectedTags.length +
    gallerySetting.selectedCameras.length +
    gallerySetting.selectedLenses.length +
    (gallerySetting.selectedRatings !== null ? 1 : 0)

  return (
    <div className="flex items-center justify-center gap-3">
      {/* 搜索和过滤按钮 - 打开命令面板 */}
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setCommandPaletteOpen(true)
        }}
        className="relative h-10 min-w-10 rounded-full border-0 bg-gray-100 px-3 transition-all duration-200 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700"
        title={t('action.search.unified.title')}
      >
        <i className="i-mingcute-search-line text-base text-gray-600 dark:text-gray-300" />
        {filterCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-blue-500 text-xs font-medium text-white">
            {filterCount}
          </span>
        )}
      </Button>

      {/* 地图探索按钮 */}
      <Button
        variant="ghost"
        size="sm"
        onClick={() => navigate('/explory')}
        className="h-10 w-10 rounded-full border-0 bg-gray-100 transition-all duration-200 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700"
        title={t('action.map.explore')}
      >
        <i className="i-mingcute-map-pin-line text-base text-gray-600 dark:text-gray-300" />
      </Button>

      {/* 视图设置按钮（合并排序和列数） */}
      <ResponsiveActionButton
        icon="i-mingcute-layout-grid-line"
        title={t('action.view.title')}
        badge={hasViewCustomization ? '●' : undefined}
      >
        <ViewPanel />
      </ResponsiveActionButton>

      {injectConfig.useApi && (
        <>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setManageOpen(true)}
            className="relative h-10 w-10 rounded-full border-0 bg-gray-100 transition-all duration-200 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700"
            title={t('action.manage.title')}
          >
            <i className="i-mingcute-settings-3-line text-base text-gray-600 dark:text-gray-300" />
          </Button>

          <Dialog open={manageOpen} onOpenChange={setManageOpen}>
            <DialogContent className="max-h-[85vh] max-w-4xl" aria-describedby="manage-panel-description">
              <DialogTitle className="sr-only">{t('action.manage.title')}</DialogTitle>
              <DialogDescription id="manage-panel-description" className="sr-only">
                {t('action.manage.subtitle')}
              </DialogDescription>
              <div className="flex h-full min-h-0 flex-1 flex-col gap-4">
                <div className="flex justify-end">
                  <DialogClose asChild>
                    <Button variant="ghost" size="sm" className="h-8 px-3">
                      <i className="i-mingcute-close-line mr-1 text-base" />
                      {t('action.manage.close')}
                    </Button>
                  </DialogClose>
                </div>
                <ManagePanel
                  onRequestReload={() => {
                    window.location.reload()
                  }}
                />
              </div>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  )
}
