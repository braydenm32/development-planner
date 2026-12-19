// Share › Plans (PDF), Send and comments, and 3D print, from Share's sections (src/components/ShareSections.tsx),
// and Share › DA pack (src/da), which Plans points to.

import { useState, type ReactNode } from 'react'
import { DaPackSection } from '../../da/DaPackSection'
import { FineTuningFields, FloorScaleSelect, PaperSelect, PdfFurnitureToggle, PdfPages, PdfPlans, PdfSketchToggle, PlansCaveat, PlansContents, PrintDownloads, PrintInstructions, PrintParts, PrintSettingsFields, SendProject } from '../../components/ShareSections'
import { pdfChoices } from '../../components/printFiles'
import { PdfAerialToggle } from '../../components/PdfAerialToggle'
import { useHasAerial, useSheetAerial } from '../../map/aerialGround'
import { usePhone } from '../../phone/device'
import { useFoldFocus } from '../../nav/foldFocus'
import { tabRoute } from '../../nav/route'
import { navigate, useRouter } from '../../nav/router'
import { ShareFirst } from '../../phone/ShareFirst'
import type { PrintSettings } from '../../print/build'
import { ShareLinksSection } from '../../share-links/ShareLinks'
import { useLoaded } from '../useSite'
import { Waiting } from './Waiting'

export function PlansTab() {
  const d = useLoaded()
  const phone = usePhone()
  // The aerial photo under the site plan: only once the block is on the map, and only when ticked.
  const placed = useHasAerial()
  const aerialOn = placed && !!d?.printPrefs.pdfAerial
  const aerial = useSheetAerial(d?.survey.origin, d?.terrain.grid, aerialOn)
  if (!d) return <Waiting />
  const { printPrefs, changePrintPrefs } = d
  const pdf = { plan: d.plan, survey: d.survey, terrain: d.terrain, earth: d.earth, up: d.view.up, ...pdfChoices(printPrefs), aerial: aerialOn ? aerial : null }
  const furniture = (
    <>
      <PdfFurnitureToggle on={printPrefs.pdfFurniture} onChange={pdfFurniture => changePrintPrefs({ pdfFurniture })} />
      {!!d.plan.sketch?.length && <PdfSketchToggle on={!!printPrefs.pdfSketch} onChange={pdfSketch => changePrintPrefs({ pdfSketch })} />}
      {placed && <PdfAerialToggle on={aerialOn} ready={!!aerial} onChange={pdfAerial => changePrintPrefs({ pdfAerial })} />}
    </>
  )
  // On a phone the plans and the project file go first, to the share sheet, then the 3D print.
  if (phone)
    return (
      <>
        {/* The same caveat and page switches as on a computer (PH-23): the switches fold away under What's in it. */}
        <PlansCaveat />
        <ShareFirst d={d} aerial={pdf.aerial} />
        <div className="tool-options">
          <PaperSelect paper={printPrefs.paper} onPaper={paper => changePrintPrefs({ paper })} />
          <FloorScaleSelect {...pdf} onFloorScale={floorScale => changePrintPrefs({ floorScale })} />
        </div>
        <PlansContents>
          <PdfPages plan={d.plan} survey={d.survey} terrain={d.terrain} leaveOut={printPrefs.leaveOut} onLeaveOut={leaveOut => changePrintPrefs({ leaveOut })} furniture={furniture} />
        </PlansContents>
        <DaPackPointer />
      </>
    )
  return (
    <>
      <PdfPlans {...pdf} furniture={furniture} onLeaveOut={leaveOut => changePrintPrefs({ leaveOut })} onPaper={paper => changePrintPrefs({ paper })} onFloorScale={floorScale => changePrintPrefs({ floorScale })} />
      <DaPackPointer />
    </>
  )
}

/** The DA pack is its own Share tab; the plan set still says where, since people look for it here. */
function DaPackPointer() {
  const go = () => {
    const r = useRouter.getState().route
    navigate(tabRoute(r, 'share', 'da-pack'))
  }
  return (
    <>
      <h3>DA pack (PDF)</h3>
      <p className="muted small explain">A concept pack to start a development application with, with title blocks and a checklist. It’s with the checks now.</p>
      <button className="secondary" onClick={go}>
        Open Share › DA pack
      </button>
    </>
  )
}

/** Share › DA pack: the details for the title blocks, and the download. */
export function DaPackTab() {
  const d = useLoaded()
  if (!d) return <Waiting />
  const { printPrefs } = d
  return <DaPackSection plan={d.plan} survey={d.survey} terrain={d.terrain} earth={d.earth} up={d.view.up} {...pdfChoices(printPrefs)} />
}

export function SendTab() {
  const d = useLoaded()
  const phone = usePhone()
  if (!d) return <Waiting />
  return (
    <>
      <ShareLinksSection />
      {phone && <ShareFirst d={d} only="project" />}
      <SendProject plan={d.plan} project={d.project} onOpenProject={d.openProject} download={!phone} />
    </>
  )
}

export function PrintTab() {
  const d = useLoaded()
  if (!d) return <Waiting />
  const settings = d.printPrefs.settings
  const set = (patch: Partial<PrintSettings>) => d.changePrintPrefs({ settings: { ...settings, ...patch } })
  return (
    <>
      <PrintSettingsFields settings={settings} onChange={set} />
      <PrintParts print={d.print} settings={settings} input={{ plan: d.plan, survey: d.survey, ground: d.earth?.result.grid ?? d.terrain.grid }} />
      {/* Were Share › More's two items (SHARE-9): here the preview stays on screen while the numbers change. */}
      <PrintFold id="fine-tuning" title="3D print fine tuning">
        <FineTuningFields settings={settings} onChange={set} />
      </PrintFold>
      <PrintFold id="print-instructions" title="How to print the parts">
        <PrintInstructions />
      </PrintFold>
      <PrintDownloads plan={d.plan} settings={settings} print={d.print} />
    </>
  )
}

/** A fold at the foot of the 3D print tab, closed until opened; a link or a search result that names it opens it (TAB_FOLDS in src/nav/menu.ts). */
function PrintFold({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const [shown, setShown] = useState(false)
  const ref = useFoldFocus(id, () => setShown(true))
  return (
    <details id={id} ref={ref} className="sh-whats print-fold" open={shown} onToggle={e => setShown((e.target as HTMLDetailsElement).open)}>
      <summary>{title}</summary>
      {shown && children}
    </details>
  )
}
