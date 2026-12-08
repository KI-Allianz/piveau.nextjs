import { redirect } from "next/navigation";
import { headers as getHeaders } from "next/headers";

import { supportedLocales } from "@/lib/lang";
import { dataTypes, pickBestDataType } from "@/lib/content";

import ModelDetails from "@/components/dataset/ModelDetails";
import Header from "@/components/header/Header";
import Footer from "@/components/Footer";
import { getRequestBaseUrl } from "@/lib/request-url";

interface Props {
  params: Promise<{ id: string; locale: supportedLocales }>;
}

export default async function ModelPage({ params }: Props) {
  const { id, locale } = await params;
  const headers = await getHeaders();

  // Content negotiation up front
  const accept = headers.get("accept") ?? "";
  const match = pickBestDataType(accept, dataTypes);

  if (match) {
    redirect(
      `${process.env.DOMAIN}/${locale}/model/${id}/raw?format=${match.value}`,
    );
  }

  return (
    <div className="bg-background w-full max-w-[1920px] mx-auto shadow-[0_0_12px_rgba(0,0,0,0.17)]">
      <Header />
      <ModelDetails id={id} baseUrl={getRequestBaseUrl(headers)} />
      <Footer />
    </div>
  );
}
