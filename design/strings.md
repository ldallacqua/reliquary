# Reliquary · UI strings (en-US / pt-BR)

This file is the source of truth for the copy in Phase 1. Every key in sections 1–7 exists in `prototype.html` (`STR.en` / `STR.pt` / `PARTNAME`), so you can lift that JSON straight into the i18n files. Section 8 lists copy the app needs that the prototype doesn't use yet.

## Voice

- **Plain, short, second person.** Talk to the player as "you". Say what happened and what to do next. Use no exclamation marks.
- **Be honest about what's automatic.** Mastery is *synced*. Parts are *marked by you*, or *read from the game* when the player clicks. Always say when they were read, and never that we "detected" or "know" them.
- **Keep game terms in English where Brazilian players use them in English:** Warframe, Prime, MR, Rank, Dojo, Void, Archwing, Necramech, K-Drive, the relic tiers (Lith/Meso/Neo/Axi) and item names. Translate everything else.
- **pt-BR register:** informal "você" and natural Brazilian phrasing ("Não deu para…", "é só usar", "Pular por enquanto"). Not European Portuguese, and not a literal machine translation.
- **Use sentence case everywhere**, including buttons and tabs. Overlines are uppercased by CSS, not in the string.

## Formatting rules

- **Numbers:** always use `Intl.NumberFormat(locale)`. en-US gives `1,503,750` and pt-BR gives `1.503.750`. Render them with tabular numerals (`.nums`).
- **Platinum:** a number plus the `p` suffix in both languages (`34p`). That's the community convention in Brazil too.
- **Mastery points:** `MP` in en-US and **`PM`** in pt-BR (pontos de maestria). See "Terms the owner should confirm".
- **Relative time:** use `Intl.RelativeTimeFormat` in the app. The prototype's `time.*` keys are a stand-in.
- **Plurals:** use the i18n library's plural forms (i18next `_one` / `_other`). **pt-BR gotcha:** CLDR puts 0 in the `one` category for Portuguese, so "0 item" would come out singular. Give every countable a `_zero` form (`results.zero` = "Nenhum item"). The prototype cheats with `results` / `results.one`.
- **Placeholders** are `{name}`. Never concatenate translated fragments, because word order differs ("58,750 MP to MR 25" vs "Faltam 58.750 PM para o MR 25").
- **Typography:** use real curly quotes and an ellipsis (“ ” … ·) in both languages.

## Length budget

pt-BR runs about 30% longer. Each place below was checked in pt-BR at 1280×800 in the prototype and fits:

| Where | Longest pt-BR | How it fits |
|---|---|---|
| Foundry tabs (6 + More) | "Corpo a corpo", "Secundárias" | The row fits with the 240 px search at 1280 |
| Filter chips | "Não masterizados" | Stays on one row at 1280 with sort and density |
| Card footer | "Não masterizado" + "+6.000 PM" | 272 px minimum card width |
| Strategy tabs | "De relíquias", "Com platina" | Fixed segmented control; the description ellipsizes |
| Title-bar tagline | "Seu companheiro de fundição e maestria" | Shown only at ≥1800 px |
| Helper row cost | "só o que falta", "13 relíquias" | 112 px column |
| Nav "soon" items | "Ciclos do mundo · EM BREVE" | Icon-only below 1600; labels at ≥1600 |

When you add strings, test them in pt-BR at 1280×800 first.

## Terms the owner should confirm

| Term | Choice | Why / alternative |
|---|---|---|
| Mastery points | **PM** (pt-BR) / MP (en-US) | Many Brazilian players just say "MP" or "XP de maestria". Switching is a change to `mh.unit` and the `mp.*` keys. |
| Mastered / Leveling | **Masterizado / Upando** | These are the words players actually use. The formal pair "Dominado / Em progresso" reads stiff. |
| Vaulted | **No cofre** | Literal and clear. Some players say "vaultado"; avoid it in UI. |
| Prime Resurgence | kept in English | Check the in-game pt-BR name of the event. If the game localizes it, use that. |
| Void Fissure | **Fenda do Void** | Check against the in-game pt-BR term. |
| Foundry | **Fundição** | Should match the in-game pt-BR name. Verify. |
| Private-profile help | generic wording | `onb.private.b` doesn't name the exact menu path. Confirm the in-game path in both languages and make the copy specific before shipping. |
| App name | Reliquary | pt-BR players may read it as "Relicário". Keep the brand untranslated. |

## 1. Shell (title bar, nav, window)

| Key | en-US | pt-BR |
|---|---|---|
| `nav.foundry` | Foundry | Fundição |
| `nav.mastery` | Mastery | Maestria |
| `nav.relics` | Relics | Relíquias |
| `nav.world` | World timers | Ciclos do mundo |
| `nav.market` | Market | Mercado |
| `nav.soon` | Soon | Em breve |
| `nav.soonTip` | Coming in a later update | Chega numa próxima atualização |
| `nav.settings` | Settings | Configurações |
| `app.tagline` | Foundry & mastery companion | Seu companheiro de fundição e maestria |
| `win.min` | Minimize | Minimizar |
| `win.max` | Maximize | Maximizar |
| `win.close` | Close | Fechar |
| `profile.synced` | Synced {t} | Sincronizado {t} |
| `profile.syncing` | Syncing profile… | Sincronizando perfil… |
| `profile.failed` | Sync failed · retry | Falha ao sincronizar · tentar |
| `profile.refresh` | Refresh profile | Atualizar perfil |
| `profile.tip` | Mastery from your public profile | Maestria do seu perfil público |
| `time.now` | just now | agora mesmo |
| `time.min` | {n} min ago | há {n} min |
| `time.hours` | {n} h ago | há {n} h |
| `close` | Close | Fechar |

## 2. Foundry (tabs, search, filters, cards)

| Key | en-US | pt-BR |
|---|---|---|
| `foundry.title` | Foundry | Fundição |
| `tab.all` | All | Todos |
| `tab.warframe` | Warframes | Warframes |
| `tab.primary` | Primary | Primárias |
| `tab.secondary` | Secondary | Secundárias |
| `tab.melee` | Melee | Corpo a corpo |
| `tab.modular` | Modular | Modulares |
| `tab.more` | More | Mais |
| `cat.companion` | Companions | Companheiros |
| `cat.archwing` | Archwing | Archwing |
| `cat.archgun` | Arch-guns | Arch-guns |
| `cat.archmelee` | Arch-melee | Arch-melee |
| `cat.robotic` | Robotic weapons | Armas robóticas |
| `cat.amp` | Amps | Amplificadores |
| `cat.kdrive` | K-Drives | K-Drives |
| `cat.necramech` | Necramechs | Necramechs |
| `one.warframe` | Warframe | Warframe |
| `one.primary` | Primary | Primária |
| `one.secondary` | Secondary | Secundária |
| `one.melee` | Melee | Corpo a corpo |
| `one.companion` | Sentinel | Sentinela |
| `one.archwing` | Archwing | Archwing |
| `search.ph` | Search items | Buscar itens |
| `search.clear` | Clear search | Limpar busca |
| `f.mastered` | Mastered | Masterizados |
| `f.leveling` | Leveling | Upando |
| `f.unmastered` | Not mastered | Não masterizados |
| `f.owned` | Has owned parts | Com peças |
| `f.prime` | Prime | Prime |
| `f.vaulted` | Vaulted | No cofre |
| `f.fav` | Favorites | Favoritos |
| `sort.label` | Sort | Ordenar |
| `sort.name` | Name | Nome |
| `sort.state` | Mastery state | Estado de maestria |
| `sort.parts` | Parts owned | Peças que você tem |
| `sort.mr` | MR requirement | MR exigido |
| `density.gallery` | Gallery | Galeria |
| `density.compact` | Compact | Compacto |
| `results` | {n} items | {n} itens |
| `results.one` | 1 item | 1 item |
| `manual` | Parts: marked by you | Peças: marcadas por você |
| `manual.tip` | Click a part to mark it owned. Marks stay on this PC. | Clique numa peça para marcar que você tem. As marcações ficam neste PC. |
| `st.mastered` | Mastered | Masterizado |
| `st.rank` | Rank {r}/{m} | Rank {r}/{m} |
| `st.unmastered` | Not mastered | Não masterizado |
| `st.ready` | Ready to build | Pronto para construir |
| `mp.gain` | +{n} MP | +{n} PM |
| `mp.left` | {n} MP left | faltam {n} PM |
| `mp.total` | {n} MP | {n} PM |
| `parts` | {a}/{b} | {a}/{b} |
| `chip.missing` | {p} · click to mark owned | {p} · clique para marcar que você tem |
| `chip.full` | {p} · owned · click to undo | {p} · você tem · clique para desfazer |
| `chip.partial` | {p} · {a} of {b} owned · click to add | {p} · {a} de {b} · clique para somar |
| `tag.vaulted` | Vaulted | No cofre |
| `tag.prime` | Prime | Prime |
| `tag.tradable` | Tradable | Negociável |
| `fav.add` | Add to favorites | Favoritar |
| `fav.remove` | Remove from favorites | Desfavoritar |
| `mr.req` | MR {n} | MR {n} |

## 3. Item drawer

| Key | en-US | pt-BR |
|---|---|---|
| `d.close` | Close | Fechar |
| `d.prev` | Previous item | Item anterior |
| `d.next` | Next item | Próximo item |
| `d.pos` | {i} of {n} | {i} de {n} |
| `d.mastery` | Mastery | Maestria |
| `d.rankOf` | Rank {r} of {m} | Rank {r} de {m} |
| `d.earned` | {a} of {b} MP earned · {c} MP left | {a} de {b} PM · faltam {c} PM |
| `d.masteredT` | Mastered | Masterizado |
| `d.masteredS` | {n} MP counted toward your rank | {n} PM somados ao seu rank |
| `d.notT` | Not mastered yet | Ainda não masterizado |
| `d.notS` | Reach rank {m} for +{n} MP | Chegue ao rank {m} para ganhar +{n} PM |
| `d.components` | Components | Componentes |
| `d.tracked` | Marked by you | Marcado por você |
| `d.dropsFrom` | Drops from | Cai em |
| `d.noDrops` | No drop data yet. Check the wiki. | Ainda sem dados de drop. Confira a wiki. |
| `d.markOwned` | Mark owned | Marcar que tenho |
| `d.owned` | Owned | Tenho |
| `d.ownedN` | {a}/{b} owned | {a}/{b} que tenho |
| `d.build` | Build | Construção |
| `d.credits` | {n} credits | {n} créditos |
| `d.acquire` | How to get it | Como conseguir |
| `acq.relics` | Parts come from Void relics. Open them in Void Fissure missions. | As peças vêm de relíquias do Void. Abra-as em missões de Fenda do Void. |
| `acq.vaulted` | Its relics are vaulted. Trade for the parts, or wait for Prime Resurgence. | As relíquias estão no cofre. Troque pelas peças ou espere o Prime Resurgence. |
| `acq.market` | Blueprint from the Market{c}. Parts drop from {b}. | Diagrama no Mercado{c}. As peças caem de {b}. |
| `acq.marketOnly` | Blueprint from the Market{c}. | Diagrama no Mercado{c}. |
| `acq.dojo` | Research it in your clan Dojo ({lab}), then buy the blueprint there. | Pesquise no Dojo do seu clã ({lab}) e compre o diagrama lá. |
| `d.market` | Market prices | Preços no mercado |
| `m.set` | Full set | Set completo |
| `m.need` | What you still need | O que falta para você |
| `m.src` | warframe.market · median of {n} sell orders · {t} | warframe.market · mediana de {n} ofertas de venda · {t} |
| `m.untradable` | This item can't be traded. | Este item não pode ser negociado. |
| `m.unavailable` | No one is selling right now. | Ninguém está vendendo agora. |
| `m.loading` | Loading prices | Carregando preços |
| `d.markAll` | Mark all owned | Marcar tudo |
| `d.clear` | Clear marks | Limpar marcações |
| `d.wfm` | warframe.market | warframe.market |
| `rar.C` | Common | Comum |
| `rar.U` | Uncommon | Incomum |
| `rar.R` | Rare | Rara |
| `relic.vaulted` | Vaulted | No cofre |

Part names (`part.*`):

| Key | en-US | pt-BR |
|---|---|---|
| `part.bp` | Blueprint | Diagrama |
| `part.neuro` | Neuroptics | Neurópticos |
| `part.chassis` | Chassis | Chassi |
| `part.systems` | Systems | Sistemas |
| `part.barrel` | Barrel | Cano |
| `part.receiver` | Receiver | Receptor |
| `part.stock` | Stock | Coronha |
| `part.blade` | Blade | Lâmina |
| `part.handle` | Handle | Empunhadura |
| `part.hilt` | Hilt | Punho |
| `part.link` | Link | Conector |
| `part.disc` | Disc | Disco |
| `part.carapace` | Carapace | Carapaça |
| `part.cerebrum` | Cerebrum | Cérebro |
| `part.harness` | Harness | Arnês |
| `part.wings` | Wings | Asas |

## 4. Mastery Helper

| Key | en-US | pt-BR |
|---|---|---|
| `c.research` | Research | Pesquisa |
| `mh.title` | Mastery Helper | Assistente de Maestria |
| `mh.sub` | What to build next, and why | O que construir agora, e por quê |
| `mh.rank` | Mastery Rank | Rank de Maestria |
| `mh.toNext` | {n} MP to MR {r} | Faltam {n} PM para o MR {r} |
| `mh.avail` | Mastery still available | Maestria ainda disponível |
| `mh.availSub` | across {n} items you haven't mastered | em {n} itens que você ainda não masterizou |
| `mh.unit` | MP | PM |
| `bd.warframe` | Warframes | Warframes |
| `bd.primary` | Primary | Primárias |
| `bd.secondary` | Secondary | Secundárias |
| `bd.melee` | Melee | Corpo a corpo |
| `bd.companion` | Companions | Companheiros |
| `bd.archwing` | Archwing | Archwing |
| `bd.necramech` | Necramechs | Necramechs |
| `bd.modular` | Modular | Modulares |
| `s.easy` | Easy | Fácil |
| `s.relics` | From relics | De relíquias |
| `s.plat` | With platinum | Com platina |
| `s.easy.d` | Credits, Market and Dojo items, plus what you already own. Most mastery for the least effort. | Itens de créditos, Mercado e Dojo, além do que você já tem. Mais maestria com menos esforço. |
| `s.relics.d` | Primes you don't have whose missing parts still drop from relics in rotation. | Primes que você não tem e cujas peças que faltam ainda caem de relíquias em rotação. |
| `s.plat.d` | Cheapest mastery per platinum on warframe.market. Prices count only the parts you're missing. | A maestria mais barata por platina no warframe.market. O preço conta só as peças que faltam. |
| `g.finish` | Finish leveling · you already own these | Termine de upar · você já tem estes |
| `g.ready` | Ready in the Foundry | Prontos na Fundição |
| `g.buy` | Buy and build | Compre e construa |
| `w.level` | Rank {r}/{m} · just use it | Rank {r}/{m} · é só usar |
| `w.ready` | All parts marked · build it now | Todas as peças marcadas · construa agora |
| `w.market` | Market blueprint | Diagrama no Mercado |
| `w.dojo` | Dojo · {lab} | Dojo · {lab} |
| `w.relicsNeed` | {n} missing parts | {n} peças faltando |
| `w.relicNeed` | 1 missing part | 1 peça faltando |
| `w.mpp` | {n} MP per platinum | {n} PM por platina |
| `w.missingOnly` | Only {parts} left | Só falta {parts} |
| `c.free` | Free | Grátis |
| `c.credits` | credits | créditos |
| `c.plat` | platinum | platina |
| `c.missing` | missing parts only | só o que falta |
| `c.set` | full set | set completo |
| `c.na` | No sellers | Sem vendedores |
| `c.relics` | {n} relics | {n} relíquias |
| `c.relic` | 1 relic | 1 relíquia |
| `c.inRotation` | in rotation | em rotação |
| `r.open` | Open in Foundry | Abrir na Fundição |
| `r.parts` | Parts {a}/{b} | Peças {a}/{b} |
| `r.partsTitle` | Mark the parts you have | Marque as peças que você tem |
| `rel.title` | Relics worth opening | Relíquias que valem abrir |
| `rel.sub` | Ranked by how many of your missing parts they hold | Ordenadas por quantas das peças que faltam elas têm |
| `rel.parts` | {n} parts you need | {n} peças que você precisa |
| `rel.part` | 1 part you need | 1 peça que você precisa |

## 5. States (error, empty, celebration, no profile)

| Key | en-US | pt-BR |
|---|---|---|
| `err.title` | Couldn't load your mastery | Não deu para carregar sua maestria |
| `err.body` | Warframe's profile service didn't answer in time. Your Foundry still works with the data from {t}. | O serviço de perfis do Warframe não respondeu a tempo. A Fundição continua funcionando com os dados de {t}. |
| `err.retry` | Try again | Tentar de novo |
| `err.cached` | Use data from {t} | Usar dados de {t} |
| `err.details` | Technical details | Detalhes técnicos |
| `err.copy` | Copy | Copiar |
| `empty.title` | No items match “{q}” | Nenhum item corresponde a “{q}” |
| `empty.titleF` | No items match these filters | Nenhum item com esses filtros |
| `empty.body` | Check the spelling, try part of the name, or loosen the filters. | Confira a grafia, tente parte do nome ou afrouxe os filtros. |
| `empty.clearSearch` | Clear search | Limpar busca |
| `empty.clearFilters` | Clear filters | Limpar filtros |
| `empty.cat` | Nothing in this category in the preview data. | Nada nesta categoria nos dados de exemplo. |
| `cel.title` | Every item mastered | Todos os itens masterizados |
| `cel.body` | Nothing left to rank up — until the next update lands. The rest of your rank comes from the Star Chart and Intrinsics. Enjoy it, Tenno. | Não sobrou nada para upar — até a próxima atualização chegar. O resto do seu rank vem do Mapa Estelar e dos Intrínsecos. Aproveite, Tenno. |
| `cel.items` | items mastered | itens masterizados |
| `cel.mp` | total mastery | maestria total |
| `cel.mr` | Mastery Rank | Rank de Maestria |
| `banner.noProfile` | Mastery isn't connected, so items show no rank yet. Your parts work either way. | A maestria não está conectada, então os itens ainda aparecem sem rank. Suas peças funcionam do mesmo jeito. |
| `banner.connect` | Connect profile | Conectar perfil |

## 6. First run / profile detection

| Key | en-US | pt-BR |
|---|---|---|
| `onb.title` | Let's find your profile | Vamos achar seu perfil |
| `onb.body` | Reliquary reads your mastery from your public Warframe profile. It finds your account in the game's log file on this PC. Nothing is uploaded, and your login is never touched. | O Reliquary lê sua maestria do seu perfil público do Warframe. Ele encontra sua conta no arquivo de log do jogo neste PC. Nada é enviado, e seu login nunca é tocado. |
| `onb.s1` | Find Warframe's log | Achar o log do Warframe |
| `onb.s1run` | Looking in %LOCALAPPDATA%\Warframe… | Procurando em %LOCALAPPDATA%\Warframe… |
| `onb.s1ok` | Found it | Encontrado |
| `onb.s2` | Read your account | Ler sua conta |
| `onb.s2ok` | Account found | Conta encontrada |
| `onb.s3` | Load your public profile | Carregar seu perfil público |
| `onb.s3run` | Asking Warframe's profile service… | Consultando o serviço de perfis do Warframe… |
| `onb.s3ok` | Profile loaded | Perfil carregado |
| `onb.cta` | Open the Foundry | Abrir a Fundição |
| `onb.manual` | Enter account ID instead | Informar o ID da conta |
| `onb.skip` | Skip for now | Pular por enquanto |
| `onb.wait` | Waiting | Aguardando |
| `onb.nolog.t` | We couldn't find Warframe's log | Não encontramos o log do Warframe |
| `onb.nolog.b` | Start Warframe on this PC and log in once. The log is created then. Already played here? Point us to the file, or enter your account ID. | Abra o Warframe neste PC e entre na conta uma vez. O log é criado nessa hora. Já jogou aqui? Mostre onde está o arquivo ou informe o ID da conta. |
| `onb.locate` | Locate EE.log… | Localizar EE.log… |
| `onb.retry` | Look again | Procurar de novo |
| `onb.private.t` | Your profile isn't public | Seu perfil não está público |
| `onb.private.b` | Warframe only shares mastery from public profiles. Allow profile viewing in Warframe's privacy settings, then try again. | O Warframe só compartilha a maestria de perfis públicos. Permita a visualização do perfil nas configurações de privacidade do Warframe e tente de novo. |
| `onb.privacy` | Read-only. Reliquary never changes game files. | Somente leitura. O Reliquary nunca altera arquivos do jogo. |

## 7. Settings

| Key | en-US | pt-BR |
|---|---|---|
| `set.title` | Settings | Configurações |
| `set.lang` | Language | Idioma |
| `set.profile` | Profile | Perfil |
| `set.auto` | Find automatically | Encontrar automaticamente |
| `set.autoD` | Reads Warframe's EE.log on this PC. | Lê o EE.log do Warframe neste PC. |
| `set.autoOk` | Account found · Nyxveil | Conta encontrada · Nyxveil |
| `set.manual` | Account ID | ID da conta |
| `set.manualD` | 24 letters and numbers. Pasting the whole user-info cookie works too. | 24 letras e números. Colar o cookie user-info inteiro também funciona. |
| `set.data` | Data | Dados |
| `set.refresh` | Refresh profile | Atualizar perfil |
| `set.refreshD` | Mastery comes from Warframe's public profile. | A maestria vem do perfil público do Warframe. |
| `set.r.launch` | On launch | Ao abrir |
| `set.r.30` | Every 30 min | A cada 30 min |
| `set.r.manual` | Manually | Manualmente |
| `set.items` | Item data | Dados dos itens |
| `set.itemsD` | Updated Dec 13, 2026 | Atualizados em 13 de dez. de 2026 |
| `set.itemsBtn` | Refresh now | Atualizar agora |
| `set.clear` | Clear all part marks | Apagar todas as marcações |
| `set.clearD` | Removes every owned mark on this PC. | Remove todas as peças marcadas neste PC. |
| `set.clearConfirm` | Click again to clear | Clique de novo para apagar |
| `set.cleared` | Cleared | Apagadas |
| `set.motion` | Motion | Animações |
| `set.m.system` | Follow Windows | Seguir o Windows |
| `set.m.reduced` | Reduced | Reduzidas |
| `set.m.full` | Full | Completas |
| `set.about` | About | Sobre |
| `set.aboutT` | Reliquary {v} · Updates itself from GitHub. Item data from WFCD (warframestat.us), part recipes from warframe-public-export-plus, prices from warframe.market. Reliquary isn't affiliated with Digital Extremes. | Reliquary {v} · Atualiza-se sozinho pelo GitHub. Dados dos itens do WFCD (warframestat.us), receitas das peças do warframe-public-export-plus, preços do warframe.market. O Reliquary não é afiliado à Digital Extremes. |

## 8. Copy the app needs that the prototype doesn't use yet

| Key | en-US | pt-BR |
|---|---|---|
| `results.zero` | No items | Nenhum item |
| `profile.private` | Profile is private | Perfil privado |
| `profile.offline` | Offline · data from {t} | Offline · dados de {t} |
| `profile.stale` | Mastery from {t} | Maestria de {t} |
| `sr.marked` (live region) | {part} marked as owned | {part} marcado como seu |
| `sr.unmarked` (live region) | {part} unmarked | {part} desmarcado |
| `sr.ready` (live region) | {item} is ready to build | {item} está pronto para construir |
| `sr.synced` (live region) | Profile synced. {n} items changed. | Perfil sincronizado. {n} itens mudaram. |
| `a11y.skip` | Skip to items | Pular para os itens |
| `a11y.drawer` | Item details | Detalhes do item |
| `a11y.ring` | Rank {r} of {m} | Rank {r} de {m} |
| `a11y.parts` | {a} of {b} parts owned | Você tem {a} de {b} peças |
| `err.offline.title` | You're offline | Você está offline |
| `err.offline.body` | Prices and profile sync need a connection. Everything you marked is saved on this PC. | Preços e sincronização do perfil precisam de conexão. Tudo o que você marcou está salvo neste PC. |
| `err.items.title` | Couldn't update item data | Não deu para atualizar os dados dos itens |
| `err.items.body` | Using the copy from {date}. New items may be missing. | Usando a cópia de {date}. Itens novos podem estar faltando. |
| `err.market.title` | Prices are unavailable | Preços indisponíveis |
| `err.market.body` | warframe.market didn't answer. Everything else works. | O warframe.market não respondeu. O resto funciona normalmente. |
| `m.stale` | Prices from {t} | Preços de {t} |
| `sync.changed` | Rank up on {n} items | Rank subiu em {n} itens |
| `update.ready` | Update ready · restart to apply | Atualização pronta · reinicie para aplicar |
| `set.manual.invalid` | That doesn't look like an account ID. It's 24 letters and numbers. | Isso não parece um ID de conta. Ele tem 24 letras e números. |
| `set.manual.ok` | Profile found · {name} | Perfil encontrado · {name} |

## 9. The inventory read from the game

The warning (`inv.risk`) states the risk plainly. Don't soften it, and don't add a promise that nothing will happen.

| Key | en-US | pt-BR |
|---|---|---|
| `f.buildable` | Can build now | Dá para construir |
| `f.almost` | One thing short | Falta uma coisa |
| `st.building` | Being built | Em construção |
| `st.arsenal` | In your arsenal | No seu arsenal |
| `st.missing` | Missing: {p} | Falta: {p} |
| `st.missingN` | Missing: {p} {a}/{b} | Falta: {p} {a}/{b} |
| `st.missingCredits` | Missing: {n} credits | Faltam {n} créditos |
| `st.missingRank` | Needs MR {n} | Precisa de MR {n} |
| `st.buildFirst` | Build first: {p} | Construa antes: {p} |
| `chip.has` | {p} · you have it | {p} · você tem |
| `chip.hasN` | {p} · you have {a} of {b} | {p} · você tem {a} de {b} |
| `chip.lacks` | {p} · you don't have it | {p} · você não tem |
| `chip.buildable` | {p} · you can build it now | {p} · dá para construir agora |
| `chip.blueprint` | {p} · you have its blueprint | {p} · você tem o diagrama |
| `chip.building` | {p} · being built | {p} · em construção |
| `inv.ask` | Read my inventory | Ler meu inventário |
| `inv.wait` | Waiting for the game | Esperando o jogo |
| `inv.waitB` | Log in to Warframe, or finish a mission, with Reliquary open. Your inventory comes by itself. | Entre no Warframe ou termine uma missão com o Reliquary aberto. Seu inventário chega sozinho. |
| `inv.reading` | Reading… | Lendo… |
| `inv.readingB` | Your inventory just arrived in the game. This takes a few seconds. | Seu inventário acabou de chegar no jogo. Leva poucos segundos. |
| `inv.readAt` | Inventory · {t} | Inventário · {t} |
| `inv.readB` | It updates by itself when you log in and after each mission. What you claim or start building in your ship may only show after the next one. | Ele se atualiza sozinho quando você entra no jogo e depois de cada missão. O que você coleta ou começa a construir na nave pode só aparecer depois da próxima. |
| `inv.updated` | Inventory updated | Inventário atualizado |
| `inv.deaf` | Can't follow the game | Sem contato com o jogo |
| `inv.taken` | Another program, such as Overwolf, is following the game's log, and only one can at a time. Close it completely and Reliquary carries on by itself. | Outro programa, como o Overwolf, está acompanhando o log do jogo, e só um consegue por vez. Feche-o por completo e o Reliquary continua sozinho. |
| `inv.deafB` | Windows didn't let Reliquary follow the game's log. It keeps trying. If this stays, restart Reliquary. | O Windows não deixou o Reliquary acompanhar o log do jogo. Ele continua tentando. Se isso não passar, reinicie o Reliquary. |
| `inv.failed` | Inventory not read | Inventário não lido |
| `inv.kept` | Last read: {t} | Última leitura: {t} |
| `inv.err.game-closed` | Warframe closed before the reading was done. It tries again the next time you log in. | O Warframe fechou antes do fim da leitura. Ele tenta de novo quando você entrar no jogo. |
| `inv.err.game-denied` | The game or Windows blocked the reading. Reliquary doesn't work around that, so it stopped. To try again, turn it off and on in Settings. | O jogo ou o Windows bloqueou a leitura. O Reliquary não contorna isso, então parou. Para tentar de novo, desative e ative nas Configurações. |
| `inv.err.inventory-missing` | The game had already put the inventory away. It tries again after your next mission. | O jogo já tinha guardado o inventário. Ele tenta de novo depois da sua próxima missão. |
| `inv.err.other` | Something went wrong while reading. It tries again after your next mission. | Algo deu errado na leitura. Ele tenta de novo depois da sua próxima missão. |
| `inv.t` | Read your inventory from the game? | Ler seu inventário do jogo? |
| `inv.b` | Once on, Reliquary follows the game's log. When your inventory arrives, at login and after each mission, it reads it from the game's memory by itself, for a few seconds at most, to show what you can build. It never reads at any other moment. | Depois de ativado, o Reliquary acompanha o log do jogo. Quando seu inventário chega, ao entrar e depois de cada missão, ele o lê sozinho da memória do jogo, por poucos segundos, para mostrar o que dá para construir. Ele nunca lê em outro momento. |
| `inv.p1` | It only reads. It never writes to the game or changes anything in it. | Ele só lê. Nunca escreve no jogo nem muda nada nele. |
| `inv.p2` | It takes your items and their amounts. Never your account ID, name or login. | Ele pega seus itens e as quantidades. Nunca o ID da conta, o nome ou o login. |
| `inv.p3` | The result stays on this PC. | O resultado fica neste PC. |
| `inv.riskT` | Your account may be at risk | Sua conta pode correr risco |
| `inv.risk` | Warframe's terms forbid unauthorized programs that collect information about the game, and Digital Extremes hasn't approved this one. That can lead to a suspension or a ban, even though Reliquary only reads. | Os termos do Warframe proíbem programas não autorizados que coletam informações do jogo, e a Digital Extremes não aprovou este. Isso pode levar a suspensão ou banimento, mesmo que o Reliquary só leia. |
| `inv.no` | Not now | Agora não |
| `inv.yes` | I accept the risk, turn it on | Aceito o risco, ativar |
| `d.fromGame` | From your inventory · {t} | Do seu inventário · {t} |
| `d.canBuild` | You have everything. Build it in the game's Foundry. | Você tem tudo. Construa na Fundição do jogo. |
| `d.isBuilding` | Being built in the game's Foundry | Em construção na Fundição do jogo |
| `d.inArsenal` | You already have one in your arsenal | Você já tem um no seu arsenal |
| `d.lacks` | Missing: {l} | Falta: {l} |
| `d.recipe` | To build it: | Para construir: |
| `d.partBuildable` | You can build this part now | Dá para construir esta peça agora |
| `d.partBlueprint` | You have its blueprint, but something is missing | Você tem o diagrama, mas falta alguma coisa |
| `d.partBuilding` | Being built now | Em construção agora |
| `g.almost` | Almost there | Quase lá |
| `w.readyInv` | You have everything · build it now | Você tem tudo · construa agora |
| `w.arsenal` | In your arsenal · just use it | No seu arsenal · é só usar |
| `r.partsInv` | Parts in your inventory | Peças no seu inventário |
| `set.inv` | Inventory | Inventário |
| `set.invT` | Read from the game | Ler do jogo |
| `set.invOff` | Off. Parts are marked by you. | Desativado. As peças são marcadas por você. |
| `set.invNew` | On, waiting for the game | Ativado, esperando o jogo |
| `set.invOn` | On · read {t} | Ativado · lido {t} |
| `set.invOffD` | Turning it off deletes the inventory saved on this PC and brings your own marks back. | Desativar apaga o inventário salvo neste PC e traz suas marcações de volta. |
| `set.invBtnOn` | Turn on… | Ativar… |
| `set.invBtnOff` | Turn off | Desativar |
