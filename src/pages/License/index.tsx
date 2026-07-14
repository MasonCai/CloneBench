import SideRail from "@/components/SideRail";
import LicenseCenter from "@/features/licensing/ui/LicenseCenter";

type LicensePageProps = { history: { push: (path: string) => void } };

const LicensePage = ({ history }: LicensePageProps) => (
  <div className="ibf-shell">
    <SideRail history={history} />
    <div className="ibf-shell__main">
      <LicenseCenter />
    </div>
  </div>
);

export default LicensePage;
