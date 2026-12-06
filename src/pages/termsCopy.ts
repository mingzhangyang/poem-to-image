import type { Language } from '../translations';
import { policyCopy, type PolicyCopy } from './legalCopy';

// Complete parallel translations, loaded only by the respective legal route.
const sections: Record<Language, [string, ...string[]][]> = {
  "en": [
    [
      "Scope and free creation",
      "Local creation, templates and image export/copy/share tools are free. Creator plans, other account-backed cloud features and AI generation require sign-in. This is a proposed revision, not an approved new commercial agreement."
    ],
    [
      "Creator plans",
      "Creator plans are bought with one-time payments through Stripe; price and plan contents are confirmed at checkout. A fulfilled eligible purchase unlocks or renews 12 months of Creator; the latest qualifying expiry applies. Private cloud storage depends on the plan; with several purchases within their 12 months, the largest applies. No subscription or automatic renewal. See Pricing and Account for current project, storage, template, version and public-share limits."
    ],
    [
      "Included AI credits",
      "Each plan includes AI background credits. AI backgrounds are optional; credits are spent only on them, and Creator ending does not remove remaining credits. Creator storage and sharing are not exchanged for credits. Credits are reserved at server acceptance and consumed on success; server-side failure triggers a restoration attempt. Leaving the editor does not guarantee cancellation. Provider output and availability vary. No credit-expiry, cash-value or transferability policy is established here."
    ],
    [
      "Your work and sharing",
      "You retain rights you lawfully hold in your works and underlying materials; saving/publishing does not transfer ownership to InkPoem. Ensure permission for text, images, fonts and other materials. Saving permits processing necessary for the requested private service; publishing permits hosting/display of the flattened work and metadata at the link and, if selected, Gallery. Public links including permanent links can be copied or cached. AI output may not be exclusive or free of third-party rights."
    ],
    [
      "Content and reports",
      "Use the service lawfully, respect rights/privacy/safety, and do not publish unauthorized, unlawful or malicious content or abuse other users/service. Eligible Gallery submissions may appear before manual review; visitors may report them, and maintainers may unlist or revoke inappropriate/infringing works. Gallery withdrawal alone does not revoke the link. Contact support about moderation."
    ],
    [
      "Service limits, expiry and data",
      "Account/site quotas, rate limits, budgets and maintenance may restrict new saves or publications; uninterrupted service or unlimited permanent hosting is not promised. Creator expiry or overage alone does not delete existing works/history; subsequent saves can be limited and ordinary version rotation applies. Read, export where supported and delete existing content. Keep local exports/removal keys and contact support before closure. See Privacy for deletion and necessary records; exact backup and retention commitments await approval."
    ],
    [
      "Refunds, disputes and support",
      "Contact support with a checkout reference, never card details or credentials. Signed refund/dispute events are recorded for human review; they do not automatically reverse credits, revoke Creator or delete works. Refund, dispute, credit expiry and financial-adjustment policies await approval. This draft creates neither a right to nor prohibition on a particular refund and does not limit applicable mandatory rights. Formal terms and effective date require owner review."
    ]
  ],
  "zh-CN": [
    [
      "适用范围与免费创作",
      "本地创作、模板及图片导出、复制和分享工具免费。Creator 套餐、其他账户云端功能及 AI 生成需要登录。本修订版为拟议条款，不是已批准的新商业协议。"
    ],
    [
      "Creator 套餐",
      "Creator 套餐通过 Stripe 一次性付款购买，价格和套餐内容以结账确认信息为准。符合条件且成功履约的购买解锁或续期 12 个月 Creator，取有效购买对应的最晚到期日。私人云端存储空间取决于套餐；12 个月内有多笔购买时，按其中最大的计算。不订阅、不自动续费。项目、存储、模板、历史版本及公开分享限额见定价页和账户。"
    ],
    [
      "附赠的 AI 积分",
      "每个套餐附赠 AI 背景生成积分。AI 背景是可选功能，积分只在生成时扣除；Creator 到期不会清除剩余积分。Creator 存储及分享权益不按积分兑换。服务器接受请求时预留积分，成功生成扣除显示的积分；服务端失败会尝试恢复，离开编辑器不保证取消请求。服务商输出和可用性可能变化。本草案不设积分有效期、现金价值或可转让政策。"
    ],
    [
      "作品权利与分享",
      "你保留依法享有的作品及基础素材权利，保存或发布不将所有权转让给 InkPoem。需确保诗文、图片、字体等素材获得必要许可。保存授权提供所请求私人服务所需的处理；发布授权在链接和主动选择的图库中托管、展示合成图片及元数据。公开链接（含永久链接）可能被他人复制或缓存。AI 内容不保证独占性或无第三方权利。"
    ],
    [
      "内容规范与举报",
      "请合法使用服务，尊重他人权利、隐私和安全，不发布无权使用、违法或恶意内容，不滥用其他用户或服务。符合条件的图库作品可先发布后审核；访客可举报，维护者可撤下或撤销不当或侵权作品。仅撤下图库不撤销链接。审核问题请联系支持。"
    ],
    [
      "服务限制、到期及数据",
      "账户/全站配额、限流、预算及维护可能限制新增保存或发布，不承诺不间断服务或无限永久托管。Creator 到期或超额本身不会删除已有作品及历史；后续保存可能受限，正常滚动保留规则仍适用。可读取、在支持时导出及删除已有内容。保留本地导出文件和撤销凭证，注销前联系支持。删除及必要留存见隐私政策；确切备份、保留承诺待批准。"
    ],
    [
      "退款、拒付与联系",
      "支付问题请提供结账引用联系支持，不要提供银行卡信息或凭证。已签名退款和拒付事件供人工审核，不自动扣减积分、撤销 Creator 或删除作品。退款、拒付、积分有效期及财务调整政策待批准。本草案既不创设特定退款权利也不禁止退款，不限制适用的强制性权利。正式条款和生效日期需所有者审核。"
    ]
  ],
  "zh-TW": [
    [
      "適用範圍與免費創作",
      "本機創作、範本及圖片匯出、複製和分享工具免費。Creator 方案、其他帳戶雲端功能及 AI 產生須登入。本修訂版為擬議條款，不是已批准的新商業協議。"
    ],
    [
      "Creator 方案",
      "Creator 方案透過 Stripe 一次性付款購買，價格與方案內容以結帳確認資訊為準。符合條件且成功履約的購買解鎖或續期 12 個月 Creator，取有效購買對應的最晚到期日。私人雲端儲存空間取決於方案；12 個月內有多筆購買時，以其中最大者計算。不訂閱、不自動續約。專案、儲存、範本、歷史版本及公開分享限額見定價頁及帳戶。"
    ],
    [
      "附贈的 AI 點數",
      "每個方案附贈 AI 背景產生點數。AI 背景是選用功能，點數只在產生時扣除；Creator 到期不會清除剩餘點數。Creator 儲存及分享權益不按點數兌換。伺服器接受請求時預留點數，成功產生扣除顯示的點數；伺服器端失敗會嘗試恢復，離開編輯器不保證取消請求。供應商輸出和可用性可能變動。本草案不設點數有效期限、現金價值或可轉讓政策。"
    ],
    [
      "作品權利與分享",
      "你保留依法享有的作品及基礎素材權利，儲存或發布不將所有權轉讓予 InkPoem。須確保詩文、圖片、字型等素材獲得必要許可。儲存授權提供所請求私人服務所需的處理；發布授權在連結與主動選擇的圖庫中託管、展示合成圖片及中繼資料。公開連結（含永久連結）可能被他人複製或快取。AI 內容不保證獨占性或無第三方權利。"
    ],
    [
      "內容規範與檢舉",
      "請合法使用服務，尊重他人權利、隱私和安全，不發布無權使用、違法或惡意內容，不濫用其他使用者或服務。符合條件的圖庫作品可先發布後審核；訪客可檢舉，維護者可撤下或撤銷不當或侵權作品。僅撤下圖庫不撤銷連結。審核問題請聯絡支援。"
    ],
    [
      "服務限制、到期及資料",
      "帳戶/全站配額、限流、預算及維護可能限制新增儲存或發布，不承諾不中斷服務或無限永久託管。Creator 到期或超額本身不會刪除既有作品及歷史；後續儲存可能受限，正常滾動保留仍適用。可讀取、在支援時匯出及刪除既有內容。保留本機匯出檔及撤銷憑證，註銷前聯絡支援。刪除及必要留存見隱私政策；確切備份、保留承諾待批准。"
    ],
    [
      "退款、拒付與聯絡",
      "付款問題請提供結帳參照聯絡支援，不要提供信用卡資訊或憑證。已簽章退款及拒付事件供人工審核，不自動扣減點數、撤銷 Creator 或刪除作品。退款、拒付、點數有效期限及財務調整政策待批准。本草案既不創設特定退款權利也不禁止退款，不限制適用的強制性權利。正式條款和生效日期需所有者審核。"
    ]
  ],
  "ja": [
    [
      "適用範囲と無料制作",
      "ローカル制作、テンプレート、画像書き出し・コピー・共有ツールは無料です。Creator プラン、その他のアカウントのクラウド機能、AI 生成にはログインが必要です。本案は承認済みの新たな商業契約ではありません。"
    ],
    [
      "Creator プラン",
      "Creator プランは Stripe による一回払いで購入し、価格とプラン内容は決済時に確認します。適格な履行済み購入で Creator が12か月有効または更新され、適格購入の最も遅い期限が適用されます。非公開クラウドストレージの容量はプランにより異なり、12か月以内に複数回購入した場合は最も大きい容量が適用されます。定期購入・自動更新はありません。作品、容量、テンプレート、履歴、共有の上限は料金・アカウントページを参照してください。"
    ],
    [
      "付属の AI クレジット",
      "各プランには AI 背景生成クレジットが付いています。AI 背景は任意の機能で、クレジットは生成時にのみ消費され、Creator の期限が切れても残りのクレジットは消えません。Creator の容量・共有特典はクレジットと交換しません。サーバー受理で予約、成功時に表示量が消費され、サーバー側失敗時に復元を試みます。エディターを離れても取消しは保証されません。提供元の出力・可用性は変動し、有効期限、現金価値、譲渡可能性の方針は未決定です。"
    ],
    [
      "作品の権利と共有",
      "作品と素材について適法に有する権利を保持し、保存・公開で InkPoem に所有権は移転しません。文章、画像、フォント等の許可は利用者が確保します。保存は依頼した非公開サービスに必要な処理、公開はリンクと選択した Gallery での合成画像・メタデータの表示とホスティングを許可します。無期限を含む公開リンクは複製・キャッシュされ得ます。AI 出力の独占性や第三者権利の不存在は保証しません。"
    ],
    [
      "コンテンツと通報",
      "適法に利用し他者の権利、プライバシー、安全を尊重し、無権利・違法・悪意ある内容や利用者・サービスを害する投稿をしないでください。対象の Gallery 作品は審査前に表示され得ます。訪問者が通報でき、運営者は不適切・侵害内容を非掲載化または取消しできます。非掲載化だけではリンクは失効しません。審査に関する質問は窓口へ。"
    ],
    [
      "サービス制限、期限、データ",
      "アカウント・サイトの容量、利用回数、予算、保守で新規保存・公開が制限され得ます。無停止や無制限の永久ホスティングは約束しません。Creator 期限切れや超過だけで既存作品・保持履歴は消えませんが、後の保存は制限され通常の履歴ローテーションが適用されます。閲覧、対応する書き出し、削除が可能です。ローカル書き出し・削除キーを保管し閉鎖前に窓口へ。削除・必要記録はプライバシーポリシー参照。バックアップ・保持の確約は承認待ちです。"
    ],
    [
      "返金、異議申立て、お問い合わせ",
      "決済問題はカード・認証情報ではなく決済参照を添え窓口へ。署名済み返金・異議申立てを人の審査用に記録し、自動でクレジット減額、Creator 取消し、作品削除は行いません。返金・異議申立て・クレジット期限・財務調整方針は未承認です。本案は特定の返金権利・禁止を新設せず、適用される強行的権利を制限しません。正式規約と発効日は所有者承認が必要です。"
    ]
  ],
  "ko": [
    [
      "적용 범위 및 무료 창작",
      "로컬 창작, 템플릿, 이미지 내보내기·복사·공유 도구는 무료입니다. Creator 플랜, 기타 계정 기반 클라우드 기능, AI 생성에는 로그인이 필요합니다. 이 초안은 승인된 신규 상업 계약이 아닙니다."
    ],
    [
      "Creator 플랜",
      "Creator 플랜은 Stripe 일회성 결제로 구매하며 가격과 플랜 내용은 결제 시 확인합니다. 적격 구매가 이행되면 Creator가 12개월 활성화·갱신되며 적격 구매의 가장 늦은 만료일이 적용됩니다. 비공개 클라우드 저장공간은 플랜에 따라 다르며, 12개월 안에 여러 번 구매한 경우 가장 큰 용량이 적용됩니다. 구독과 자동 갱신은 없습니다. 작품, 저장 공간, 템플릿, 버전 및 공개 공유 한도는 요금 및 계정 페이지를 확인하세요."
    ],
    [
      "포함된 AI 크레딧",
      "각 플랜에는 AI 배경 생성 크레딧이 포함됩니다. AI 배경은 선택 기능이며 크레딧은 생성할 때만 사용되고, Creator가 만료되어도 남은 크레딧은 사라지지 않습니다. Creator 저장 및 공유 혜택은 크레딧과 교환하지 않습니다. 서버가 요청을 수락하면 예약되고 성공 시 표시량이 소비되며 서버 실패 시 복원을 시도합니다. 편집기를 나가도 취소가 보장되지 않습니다. 제공업체 출력 및 가용성이 달라질 수 있습니다. 크레딧 유효기간, 현금 가치 및 양도 정책은 정하지 않습니다."
    ],
    [
      "작품 권리와 공유",
      "창작물과 자료에 대해 적법하게 보유한 권리는 유지되며 저장·게시로 InkPoem에 소유권이 이전되지 않습니다. 텍스트, 이미지, 글꼴 등 필요한 권한을 확보해야 합니다. 저장은 요청한 비공개 서비스에 필요한 처리, 게시는 링크와 선택한 갤러리에 합성 이미지 및 메타데이터를 표시하고 호스팅하는 데 필요한 처리를 허용합니다. 영구 링크를 포함해 타인이 복사하거나 캐시할 수 있습니다. AI 출력의 독점성 및 제3자 권리 부존재는 보장하지 않습니다."
    ],
    [
      "콘텐츠 및 신고",
      "합법적으로 이용하고 타인의 권리, 개인정보와 안전을 존중하며 무단·불법·악성 콘텐츠나 사용자 및 서비스 남용을 게시하지 마세요. 적격 Gallery 작품은 수동 검토 전 표시될 수 있습니다. 방문자는 신고할 수 있고 운영자는 부적절하거나 침해하는 작품을 내리거나 취소할 수 있습니다. 갤러리에서만 내리는 것은 링크 취소가 아닙니다. 검토 관련 질문은 지원에 문의하세요."
    ],
    [
      "서비스 제한, 만료 및 데이터",
      "계정/사이트 할당량, 요청 제한, 예산, 유지보수로 신규 저장·게시가 제한될 수 있습니다. 무중단 서비스 또는 무제한 영구 호스팅을 약속하지 않습니다. Creator 만료나 한도 초과만으로 기존 작품 및 보존 이력을 삭제하지 않지만 후속 저장은 제한되고 정상 버전 순환이 적용될 수 있습니다. 열람, 지원되는 내보내기 및 삭제가 가능합니다. 로컬 파일 및 삭제 키를 보관하고 해지 전 문의하세요. 삭제와 필요 기록은 개인정보 처리방침을 참조하세요. 정확한 백업/보존 약속은 승인 대기 중입니다."
    ],
    [
      "환불, 결제 분쟁 및 문의",
      "카드 정보나 인증 정보 대신 결제 참조를 제공하여 지원에 문의하세요. 서명된 환불·분쟁은 수동 검토용으로 기록하며 자동으로 크레딧을 차감하거나 Creator를 취소하거나 작품을 삭제하지 않습니다. 환불, 분쟁, 크레딧 유효기간 및 재무 조정 정책은 미승인입니다. 특정 환불 권리나 금지를 신설하지 않고 적용되는 강행적 권리를 제한하지 않습니다. 정식 약관 및 시행일은 소유자 검토가 필요합니다."
    ]
  ],
  "es": [
    [
      "Ámbito y creación gratuita",
      "Las herramientas locales, plantillas, exportación, copia y compartición de imágenes son gratuitas. Los planes Creator, las demás funciones cloud de cuenta y la generación con IA requieren iniciar sesión. Este proyecto no es un contrato comercial nuevo aprobado."
    ],
    [
      "Planes Creator",
      "Los planes Creator se compran con un pago único mediante Stripe; precio y contenido del plan se confirman al pagar. Una compra elegible cumplida activa o renueva 12 meses de Creator; se aplica la caducidad más tardía de las compras elegibles. El almacenamiento privado en la nube depende del plan; si hay varias compras dentro de sus 12 meses, se aplica la mayor. Sin suscripción ni renovación automática. Consulta Precios y Cuenta para límites de proyectos, almacenamiento, plantillas, versiones y enlaces públicos."
    ],
    [
      "Créditos de IA incluidos",
      "Cada plan incluye créditos para fondos con IA. Los fondos con IA son opcionales; los créditos solo se gastan en ellos y el fin de Creator no elimina los créditos restantes. El almacenamiento y las publicaciones de Creator no se canjean por créditos. Se reservan al aceptar el servidor y se consumen al tener éxito; ante fallo del servidor se intenta restaurarlos. Salir del editor no garantiza cancelar. Resultados y disponibilidad pueden variar. No se establece caducidad, valor en efectivo ni transferibilidad de créditos."
    ],
    [
      "Derechos sobre obras y publicación",
      "Conservas los derechos legítimos sobre obras y materiales; guardar o publicar no transfiere propiedad a InkPoem. Debes disponer de permisos para textos, imágenes, fuentes y demás. Guardar permite el tratamiento necesario para el servicio privado; publicar permite alojar y mostrar imagen compuesta y metadatos en el enlace y Gallery si eliges. Enlaces públicos incluso permanentes pueden copiarse o almacenarse en caché. No se garantiza exclusividad ni ausencia de derechos de terceros en resultados IA."
    ],
    [
      "Contenido y denuncias",
      "Usa el servicio legalmente y respeta derechos, privacidad y seguridad ajenos. No publiques contenido sin autorización, ilegal o malicioso, ni abuses de usuarios o servicio. Las obras Gallery elegibles pueden mostrarse antes de revisión manual; visitantes pueden denunciarlas y responsables retirarlas o revocarlas. Retirar solo de galería no revoca el enlace. Contacta soporte sobre moderación."
    ],
    [
      "Límites, caducidad y datos",
      "Cuotas de cuenta/sitio, límites de solicitudes, presupuestos y mantenimiento pueden restringir nuevos guardados o publicaciones. No se promete servicio ininterrumpido ni alojamiento permanente ilimitado. Caducar Creator o exceder cuotas no borra por sí solo obras e historial; guardados posteriores pueden limitarse y aplica rotación normal. Puedes leer, exportar cuando se admita y eliminar contenido. Conserva exportaciones y claves, contacta antes de cerrar. Consulta Privacidad sobre borrado y registros necesarios; respaldo y conservación exactos requieren aprobación."
    ],
    [
      "Reembolsos, disputas y contacto",
      "Contacta soporte con referencia de compra, no tarjeta ni credenciales. Los eventos firmados de reembolso/disputa se registran para revisión humana, sin revertir créditos, revocar Creator ni borrar obras automáticamente. Políticas de reembolso, disputa, caducidad y ajustes financieros aún no aprobadas. Esta propuesta no crea derecho ni prohibición de reembolso concreto ni limita derechos imperativos. Términos formales y vigencia requieren aprobación del titular."
    ]
  ],
  "fr": [
    [
      "Champ et création gratuite",
      "Outils locaux, modèles, exportation, copie et partage d’images sont gratuits. Les offres Creator, les autres fonctions cloud liées au compte et la génération IA nécessitent une connexion. Ce projet n’est pas un nouveau contrat commercial approuvé."
    ],
    [
      "Offres Creator",
      "Les offres Creator s’achètent par paiement unique via Stripe ; prix et contenu de l’offre sont confirmés au paiement. Un achat éligible exécuté active ou renouvelle Creator pour 12 mois ; l’expiration la plus tardive des achats éligibles s’applique. Le stockage cloud privé dépend de l’offre ; si plusieurs achats sont dans leurs 12 mois, le plus grand s’applique. Ni abonnement ni renouvellement automatique. Consultez Tarifs et Compte pour limites de projets, stockage, modèles, historique et partages publics."
    ],
    [
      "Crédits IA inclus",
      "Chaque offre inclut des crédits de fonds IA. Les fonds IA sont facultatifs ; les crédits ne servent qu’à eux et la fin de Creator ne supprime pas les crédits restants. Le stockage et le partage Creator ne s’échangent pas contre des crédits. Réservés à l’acceptation serveur, consommés au succès ; un échec serveur déclenche une tentative de restitution. Quitter l’éditeur ne garantit pas l’annulation. Résultats et disponibilité peuvent varier. Aucune règle d’expiration, valeur en espèces ou transférabilité n’est établie."
    ],
    [
      "Droits sur les œuvres et partage",
      "Vous conservez les droits légitimement détenus sur œuvres et matériaux ; sauvegarder/publier ne transfère pas la propriété à InkPoem. Obtenez les autorisations pour textes, images, polices et autres. Sauvegarder permet le traitement nécessaire au service privé ; publier permet l’hébergement et l’affichage de l’image et métadonnées via le lien et Gallery si choisi. Les liens publics, même permanents, peuvent être copiés ou mis en cache. Exclusivité IA ou absence de droits tiers non garantie."
    ],
    [
      "Contenu et signalements",
      "Utilisez légalement, respectez droits, vie privée et sécurité. Ne publiez pas de contenu non autorisé, illicite ou malveillant et n’abusez pas du service ou d’autrui. Les œuvres Gallery éligibles peuvent apparaître avant examen ; les visiteurs peuvent signaler, les responsables retirer ou révoquer les œuvres inappropriées ou contrefaisantes. Retirer seulement de la galerie ne révoque pas le lien. Contactez l’assistance pour la modération."
    ],
    [
      "Limites, expiration et données",
      "Quotas de compte/site, limites, budgets et maintenance peuvent restreindre sauvegardes ou publications. Aucune disponibilité continue ni hébergement permanent illimité promis. Expiration Creator ou dépassement ne supprime pas à lui seul œuvres et historiques ; sauvegardes suivantes peuvent être restreintes et rotation normale s’applique. Consultez, exportez si possible et supprimez contenu. Conservez exports et clés ; contactez avant fermeture. Voir Confidentialité pour suppression et traces nécessaires ; sauvegardes et durées exactes attendent validation."
    ],
    [
      "Remboursements, litiges et contact",
      "Pour les paiements, fournissez une référence de commande au support, pas de carte ni identifiants. Événements signés de remboursement/litige enregistrés pour revue humaine, sans retirer automatiquement crédits, Creator ou œuvres. Politiques de remboursement, litige, expiration des crédits et ajustements financiers non approuvées. Ce projet ne crée ni droit ni interdiction d’un remboursement particulier, ni limitation de droits impératifs. Conditions et date d’effet formelles requièrent approbation."
    ]
  ],
  "de": [
    [
      "Geltungsbereich und kostenlose Gestaltung",
      "Lokale Werkzeuge, Vorlagen, Bildexport, Kopieren und Teilen sind kostenlos. Creator-Pläne, weitere kontogebundene Cloud-Funktionen und KI-Erzeugung benötigen Anmeldung. Dieser Entwurf ist kein genehmigter neuer Geschäftsvertrag."
    ],
    [
      "Creator-Pläne",
      "Creator-Pläne werden per Einmalzahlung über Stripe gekauft; Preis und Planinhalt werden beim Checkout bestätigt. Ein berechtigter erfüllter Kauf aktiviert oder verlängert zwölf Monate Creator; es gilt das späteste qualifizierte Ablaufdatum. Der private Cloud-Speicher hängt vom Plan ab; bei mehreren Käufen innerhalb ihrer zwölf Monate gilt der größte. Kein Abonnement oder automatische Verlängerung. Preis- und Kontoseite nennen aktuelle Projekt-, Speicher-, Vorlagen-, Verlaufs- und Freigabegrenzen."
    ],
    [
      "Enthaltene KI-Credits",
      "Jeder Plan enthält KI-Hintergrund-Credits. KI-Hintergründe sind optional; Credits werden nur dafür verbraucht, und das Ende von Creator entfernt kein Restguthaben. Creator-Speicher und -Freigabe werden nicht gegen Credits getauscht. Bei Serverannahme reserviert, bei Erfolg verbraucht; bei Serverfehler wird Wiederherstellung versucht. Verlassen des Editors garantiert keinen Abbruch. Ausgabe und Verfügbarkeit können variieren. Keine Gültigkeits-, Barwert- oder Übertragbarkeitsregel festgelegt."
    ],
    [
      "Rechte an Werken und Freigaben",
      "Sie behalten rechtmäßig bestehende Rechte an Werken und Materialien; Speichern/Veröffentlichen überträgt kein Eigentum an InkPoem. Erforderliche Rechte für Text, Bilder, Schriften etc. sichern. Speichern erlaubt nötige Verarbeitung für den privaten Dienst; Veröffentlichen erlaubt Hosting/Anzeige des fertigen Bildes und Metadaten über Link und gewählte Gallery. Öffentliche, auch permanente Links können kopiert oder gecacht werden. Ausschließlichkeit von KI-Ausgaben oder Freiheit von Drittrechten wird nicht garantiert."
    ],
    [
      "Inhalte und Meldungen",
      "Rechtmäßig nutzen, Rechte, Privatsphäre und Sicherheit anderer achten. Keine unberechtigten, rechtswidrigen, schädlichen Inhalte veröffentlichen oder Nutzer/Dienst missbrauchen. Berechtigte Gallery-Beiträge können vor manueller Prüfung erscheinen; Besucher können melden, Betreiber ausblenden oder widerrufen. Galerieentfernung allein widerruft nicht den Link. Bei Moderationsfragen Support kontaktieren."
    ],
    [
      "Dienstgrenzen, Ablauf und Daten",
      "Konto-/Websitequoten, Limits, Budgets und Wartung können neue Speicherungen/Veröffentlichungen begrenzen. Unterbrechungsfreiheit oder unbegrenztes permanentes Hosting nicht zugesagt. Creator-Ablauf oder Überschreitung allein löscht keine vorhandenen Werke/Verläufe; spätere Speicherungen können begrenzt sein, normale Rotation gilt. Lesen, soweit unterstützt exportieren und löschen. Lokale Exporte und Schlüssel behalten; vor Schließung Support kontaktieren. Löschung und notwendige Aufbewahrung siehe Datenschutz; genaue Backup-/Aufbewahrungszusagen warten auf Freigabe."
    ],
    [
      "Erstattungen, Anfechtungen und Kontakt",
      "Bei Zahlungsfragen Checkout-Referenz, keine Karten-/Zugangsdaten an Support. Signierte Erstattungs- und Anfechtungsereignisse werden zur manuellen Prüfung erfasst; kein automatischer Guthabenabzug, Creator-Widerruf oder Werklöschung. Regeln für Erstattung, Anfechtung, Guthabengültigkeit und finanzielle Anpassungen sind nicht genehmigt. Dieser Entwurf begründet weder Anspruch noch Verbot einer bestimmten Erstattung und beschränkt keine zwingenden Rechte. Formale Bedingungen und Inkrafttreten benötigen Betreiberfreigabe."
    ]
  ]
};

export function getTermsCopy(language: Language): PolicyCopy {
  return policyCopy(language, 'terms', sections[language]);
}
