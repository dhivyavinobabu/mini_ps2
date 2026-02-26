import AdminLayoutClient from "../../components/AdminLayoutClient";

export default function AdminResponsesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AdminLayoutClient>{children}</AdminLayoutClient>;
}
