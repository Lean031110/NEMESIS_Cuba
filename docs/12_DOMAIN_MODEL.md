# 12 — Modelo de dominio y datos inicial

Este es un mapa conceptual, no un esquema SQL aprobado. Normalización, índices, particionado y límites transaccionales se decidirán con casos de uso y benchmarks.

## 1. Identidad y jugador
- `Account`: id, username normalizado, email normalizado, password hash, estado, created_at.
- `PrivateProfile`: account_id, nombre completo, teléfono, consentimientos, propósito y retención.
- `Session`: token hash, expiración, dispositivo y revocación.
- `Character`: account_id, username visible inicial, provincia de origen, ubicación actual, atributos y estado.
- `CharacterSkill`, `CharacterNeed`, `CharacterCredential`.

## 2. Geografía
- `Territory`: país, provincia o municipio especial.
- `Municipality`, `Settlement`, `District`.
- `MapFeature`: feature id, geometría, tipo, fuente, licencia y versión.
- `Parcel`: polygon/geometry, región, zonificación, estado.
- `Building`, `Interior`, `Institution`.
- `TravelNode`, `TravelRoute`, `TravelDeparture`, `TravelBooking`.

## 3. Economía y finanzas
- `Currency`: id, código, precisión, estado.
- `LedgerAccount`: tipo, owner, moneda, estado.
- `LedgerTransaction`: id, idempotency_key, tipo, status, origin, reference, created_at.
- `LedgerEntry`: transaction_id, account_id, debit_minor, credit_minor.
- `BankAccount`: ledger_account_id, holder, product, limits.
- `TreasuryBudget`: periodo, ingresos esperados, gastos, deuda y reservas.
- `TaxRuleVersion`, `TaxAssessment`, `PaymentSchedule`.
- `CurrencySupplyEvent`, `MonetaryPolicyVersion`.
- `Asset`, `MarketOrder`, `OrderFill`, `PriceSnapshot`.

## 4. Empleo y negocios
- `Employer`, `JobPosting`, `EmploymentContract`, `WorkShift`, `Attendance`, `PayrollRun`.
- `Business`, `BusinessLicenseState`, `BusinessLocation`.
- `Product`, `InventoryLot`, `SupplierContract`, `ProductionBatch`, `Sale`, `BusinessExpense`.

## 5. Vivienda y servicios
- `Property`, `OwnershipRecord`, `RentalContract`, `ConstructionPermit`, `MaintenanceOrder`.
- `ServiceFacility`, `ServiceQueue`, `ServiceAppointment`.
- Una restricción única evita que dos títulos vigentes entren en conflicto sobre la misma parcela/propiedad.

## 6. Estado, ley y auditoría
- `Policy`, `PolicyVersion`, `PolicySimulation`, `PolicyExecution`.
- `StateIndicatorSnapshot`.
- `FineCase`, `EvidenceReference`, `Appeal`.
- `AdministrativeAuditEvent`, `SecurityAuditEvent`.
- Ningún log sensible almacena PII innecesaria.

## 7. Tiempo, módulos y eventos
- `ScheduledJob`, `JobExecution`, `WorldEvent`.
- `OutboxEvent`, `InboxReceipt`.
- `ModuleManifest`, `ModuleVersion`, `ModuleActivation`.
- `NewsPost`, `Announcement`, `ServiceStatus`.

## 8. Reglas de persistencia
- Dinero como enteros en unidades menores.
- Instantes en UTC; zona de presentación `America/Havana`.
- IDs estables y restricciones únicas.
- Fechas de vigencia en políticas y contratos.
- Eventos de negocio versionados.
- Libro contable inmutable, con reversos.
- Datos geográficos con sistema de referencia y atribución de origen.
- PII separada de datos públicos del personaje.


## 9. Entidades añadidas por especificaciones 28–35

- Vivienda: BuildingShell, HousingUnit, Household, Tenancy, PropertyTransfer, PropertyTransferTax, InteriorInstance, FurniturePlacement, GuestPermission.
- Energía: GridRegion, GeneratorUnit, Substation, FeederCircuit, ServiceIncident, HouseholdMeter, Appliance, EnergySchedule, Battery, SolarArray, EnergyBill.
- Mercados y suministro: ClassifiedListing, StatePurchaseCall, StatePurchaseOffer, Escrow, Delivery, Dispute, SupplyContract, ProductLot, Warehouse, ProcurementBudget.
- Bodega/remesas: RationEntitlement, RationPickup, RemittanceCycle, RemittanceEnvelope, RemittanceClaim.
- Contenido: MissionTemplate, MissionInstance, EventTemplate, EventInstance, Survey, SurveyResponse, Election, Candidate, Ballot, Tally.
- Administración: ClientErrorEvent, ErrorFingerprint, Incident, ModerationCase, PlayerRestriction, ManualPaymentRequest, DonationRecord, AdSlot, AdCampaign, NewsRevision.
- Ayuda: HelpArticle, HelpVersion, TutorialProgress.

Cada entidad define propietario, datos mínimos, retención, permisos, transacciones y eventos. Los votos individuales tienen privacidad reforzada; los errores de cliente se guardan saneados y separados del ledger.


## 10. Social, banca avanzada y medios

- Identidad social: PublicProfile, ProfileVisibility, ProfileShareCard, FriendRequest, Friendship, Follow, Block, Mute, SocialReport.
- Comunidad: Community, CommunityMember, CommunityRole, ChatRoom, ChatMessage, ChatModerationCase, PartyEvent, PartyInvite, RSVP, DominoTable, DominoSeat.
- Feed/campañas: FeedCandidate, RankingDecision, FeedPreference, SponsoredCampaign, AdImpression, TrendingSnapshot, ProvincialContributionSnapshot.
- Banco: CheckingAccount, SavingsAccount, SavingsGoal, LoanApplication, LoanOffer, LoanContract, LoanInstallment, LoanPayment, CreditAssessment, BankLiquiditySnapshot, LoanLossProvision. Todas las operaciones CUP usan el ledger común y sus cuentas de contraparte.
- Radio/audio: RadioStation, StationEntitlement, PlaylistVersion, Track, AudioAsset, MusicRightsRecord, PlaybackReceiptAggregate, AudioCacheManifest.
- Cliente: ClientBuild, ClientCompatibility, ClientConnectionState, ClientIncident, ReconnectCursor, AssetManifest, LoadingStage.

No guardar el historial completo de chat indefinidamente por defecto. Definir retención y export/delete según política. Los recibos de audio pueden ser agregados por estación/periodo para reportes de licencias; no necesitan almacenar hábitos individuales completos.

## 11. Entidades económicas y de simulación nacional — NC-082

Ampliación conceptual; los nombres definitivos y normalización se resuelven en schemas/migraciones.

- Catálogo: ProductDefinition, ProductVariant, UnitDefinition, ProductionRecipe, RecipeInput, RecipeOutput.
- Stock: InventoryLot, InventoryReservation, InventoryMovement, StockSnapshot, InitialWorldInventory, SpoilageRecord, InventoryAdjustment.
- Activos y producción: ProductiveAsset, Factory, ProductionFacility, ProductionLine, CapacityLease, FactoryLease, Concession, OwnershipTransfer, ProductionOrder, ProductionBatch, MaintenanceOrder, DowntimeRecord.
- Empresas y trabajo: Enterprise, EnterpriseOwnership, EnterpriseBranch, Cooperative, JointVenture, JobPosition, EmploymentContract, Shift, PayrollRun, SkillCredential.
- Hogares: HouseholdCohort, HouseholdSegment, HouseholdBudget, ConsumptionBasket, HouseholdNeed, EmploymentProfile, SocioeconomicProfile, MobilityTransition.
- Almacén y logística: Warehouse, StorageZone, WarehouseCapacity, FreightOrder, FreightLoad, TransportRoute, Shipment, Delivery, PortStorage, LogisticsContract.
- Mercados: MarketChannel, MarketListing, MarketOrder, MarketTrade, MarketPriceObservation, PriceRuleVersion, StateProcurementCall, WholesaleContract, Escrow, Dispute.
- Comercio exterior: ExternalMarketProfile, ForeignSupplier, ForeignBuyer, TradeContract, ImportOrder, ExportOrder, ForeignCurrencyAccount, CustomsCharge, ShipmentInsurance, PortReceipt.
- Simulación: SimulationRun, SimulationCheckpoint, RuleSetVersion, RandomStreamState, EconomicEvent, ScenarioRun, MetricSnapshot, PolicyProposal, PolicyExecution, ReconciliationReport.

Saldos, lotes, activos y derechos tienen dueños de datos separados. Los agregados deben poder reconciliarse con operaciones individuales cuando un NPC se materializa.
