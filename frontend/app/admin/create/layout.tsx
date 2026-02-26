import AdminLayoutClient from "../../components/AdminLayoutClient";

export default function AdminCreateLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AdminLayoutClient>{children}</AdminLayoutClient>;
}
