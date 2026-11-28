# Entity relationship diagram

Generated from `apps/backend/prisma/schema.prisma` (34 tables) by `scripts/gen-docs.py`. Chain of custody: Shipment -> WeighingRecord -> Batch -> OrderItem -> FactoryOrder. `points_ledger` is append-only.

```mermaid
erDiagram
  FACTORIES o|--o{ USERS : "factory"
  USERS ||--o{ REFRESH_TOKENS : "user"
  USERS ||--o{ DEVICE_TOKENS : "user"
  USERS ||--o{ CITIZEN_PROFILES : "user"
  LEVELS ||--o{ CITIZEN_PROFILES : "level"
  USERS ||--o{ BUSINESS_PROFILES : "user"
  USERS ||--o{ BAG_SCANS : "user"
  BAG_SCANS ||--o{ PICKUP_REQUESTS : "scan"
  PICKUP_REQUESTS ||--o{ SHIPMENTS : "request"
  USERS ||--o{ DRIVERS : "user"
  DRIVERS ||--o{ ROUTES : "driver"
  VEHICLES ||--o{ ROUTES : "vehicle"
  ROUTES ||--o{ ROUTE_STOPS : "route"
  SHIPMENTS ||--o{ ROUTE_STOPS : "shipment"
  USERS ||--o{ EMPLOYEES : "user"
  WAREHOUSES ||--o{ EMPLOYEES : "warehouse"
  MATERIAL_TYPES ||--o{ MATERIAL_PRICES : "materialType"
  FACTORIES o|--o{ MATERIAL_PRICES : "factory"
  USERS ||--o{ MATERIAL_PRICES : "createdBy"
  WAREHOUSES ||--o{ BATCHES : "warehouse"
  MATERIAL_TYPES ||--o{ BATCHES : "materialType"
  SHIPMENTS ||--o{ WEIGHING_RECORDS : "shipment"
  EMPLOYEES ||--o{ WEIGHING_RECORDS : "employee"
  MATERIAL_TYPES o|--o{ WEIGHING_RECORDS : "materialType"
  BATCHES o|--o{ WEIGHING_RECORDS : "batch"
  USERS ||--o{ POINTS_LEDGER : "user"
  WEIGHING_RECORDS o|--o{ POINTS_LEDGER : "weighing"
  FACTORIES ||--o{ FACTORY_ORDERS : "factory"
  SUPPLIER_SHIPMENTS o|--o{ FACTORY_ORDERS : "supplierShipment"
  FACTORY_ORDERS ||--o{ ORDER_ITEMS : "order"
  MATERIAL_TYPES ||--o{ ORDER_ITEMS : "materialType"
  BATCHES o|--o{ ORDER_ITEMS : "batch"
  FACTORY_ORDERS ||--o{ INVOICES : "order"
  USERS ||--o{ NOTIFICATIONS : "user"
  BUSINESS_PROFILES ||--o{ SUPPLIER_CONTRACTS : "business"
  MATERIAL_TYPES ||--o{ SUPPLIER_CONTRACTS : "materialType"
  SUPPLIER_CONTRACTS ||--o{ SUPPLIER_SHIPMENTS : "contract"
  FACTORIES o|--o{ SUPPLIER_SHIPMENTS : "factory"
  DRIVERS o|--o{ SUPPLIER_SHIPMENTS : "driver"
  VEHICLES o|--o{ SUPPLIER_SHIPMENTS : "vehicle"
  USERS ||--o{ SUPPLIER_SHIPMENTS : "createdBy"
  SUPPLIER_SHIPMENTS ||--o{ WEIGH_SLIPS : "supplierShipment"
  USERS ||--o{ WEIGH_SLIPS : "createdBy"
  SUPPLIER_SHIPMENTS ||--o{ SUPPLIER_PAYMENTS : "supplierShipment"
  BUSINESS_PROFILES ||--o{ SUPPLIER_PAYMENTS : "business"
  USERS o|--o{ SUPPLIER_PAYMENTS : "paidBy"
  USERS {
    Int id PK
    String name
    String phone
    String email
    String passwordHash
    enum role
    Int factoryId
    Boolean isActive
    DateTime createdAt
    String totpSecret
    DateTime totpEnabledAt
    Int totpLastStep
    Boolean trainingConsent
    DateTime trainingConsentAt
  }
  REFRESH_TOKENS {
    Int id PK
    Int userId
    String tokenHash
    DateTime expiresAt
    DateTime revokedAt
    DateTime createdAt
  }
  DEVICE_TOKENS {
    Int id PK
    Int userId
    String token
    String platform
    DateTime createdAt
    DateTime updatedAt
  }
  LEVELS {
    Int id PK
    String name
    Int minPoints
    Decimal multiplier
  }
  CITIZEN_PROFILES {
    Int userId PK
    Int levelId
    Int totalPoints
    String address
    Float lat
    Float lng
  }
  BUSINESS_PROFILES {
    Int userId PK
    String businessName
    String businessType
    String agreementRef
    Float lat
    Float lng
  }
  BAG_SCANS {
    Int id PK
    Int userId
    String imageUrl
    Float fillLevel
    String contentType
    Float contamination
    Float confidence
    enum source
    Float aiFillLevel
    String modelVersion
    Boolean userCorrected
    String correctedContentType
    Float lat
    Float lng
    DateTime scannedAt
  }
  PICKUP_REQUESTS {
    Int id PK
    Int scanId
    enum decision
    enum status
    enum channel
    enum reward
    Int createdById
    DateTime requestedAt
  }
  SHIPMENTS {
    Int id PK
    Int requestId
    String qrCode
    Float gpsLat
    Float gpsLng
    enum sourceType
    String handoverCode
    enum status
    DateTime createdAt
    DateTime updatedAt
  }
  VEHICLES {
    Int id PK
    String plate
    String type
    Decimal capacityKg
    Boolean isActive
  }
  DRIVERS {
    Int userId PK
    String licenseNo
    enum status
  }
  ROUTES {
    Int id PK
    Int driverId
    Int vehicleId
    DateTime routeDate
    enum status
  }
  ROUTE_STOPS {
    Int id PK
    Int routeId
    Int shipmentId
    Int stopOrder
    DateTime collectedAt
    String proofUrl
  }
  WAREHOUSES {
    Int id PK
    String name
    String address
    Decimal capacityKg
  }
  EMPLOYEES {
    Int userId PK
    Int warehouseId
    String position
  }
  MATERIAL_TYPES {
    Int id PK
    String name
    Decimal pointFactor
    Decimal pricePerKg
    Decimal co2KgPerKg
    String co2Source
    Boolean isActive
  }
  MATERIAL_PRICES {
    Int id PK
    Int materialTypeId
    enum kind
    Decimal pricePerKg
    DateTime effectiveFrom
    Int factoryId
    Int createdById
    DateTime createdAt
  }
  BATCHES {
    Int id PK
    Int warehouseId
    Int materialTypeId
    Decimal weightKg
    String grade
    enum status
    DateTime createdAt
  }
  WEIGHING_RECORDS {
    Int id PK
    Int shipmentId
    Int employeeId
    Int materialTypeId
    Int batchId
    Decimal actualWeightKg
    String grade
    Boolean accepted
    String rejectReason
    Decimal payout
    DateTime paidAt
    Int paidById
    DateTime weighedAt
  }
  POINTS_LEDGER {
    Int id PK
    Int userId
    Int weighingId
    Int points
    enum reason
    DateTime createdAt
  }
  FACTORIES {
    Int id PK
    String name
    String contact
    String address
  }
  FACTORY_ORDERS {
    Int id PK
    Int factoryId
    enum status
    DateTime orderedAt
    DateTime deliveredAt
    Int supplierShipmentId
  }
  ORDER_ITEMS {
    Int id PK
    Int orderId
    Int materialTypeId
    Int batchId
    Decimal quantityKg
    Decimal unitPrice
  }
  INVOICES {
    Int id PK
    Int orderId
    String number
    Decimal total
    enum status
    DateTime issuedAt
    DateTime dueAt
    DateTime paidAt
  }
  NOTIFICATIONS {
    Int id PK
    Int userId
    String title
    String body
    Boolean isRead
    DateTime sentAt
    Int shipmentId
  }
  CONTACT_MESSAGES {
    Int id PK
    String name
    String contact
    String message
    DateTime createdAt
  }
  AUDIT_LOGS {
    Int id PK
    Int actorId
    String action
    Int targetUserId
    enum details
    DateTime createdAt
  }
  OTP_CODES {
    Int id PK
    String phone
    String codeHash
    Int attempts
    DateTime expiresAt
    DateTime consumedAt
    DateTime failedAt
    DateTime createdAt
  }
  SUPPLIER_CONTRACTS {
    Int id PK
    Int businessUserId
    Int materialTypeId
    Decimal buyPricePerKg
    Decimal tolerancePct
    Decimal expectedMonthlyKg
    String pickupSchedule
    Int paymentTermsDays
    DateTime startsAt
    DateTime endsAt
    Boolean isActive
    String notes
    DateTime createdAt
  }
  SUPPLIER_SHIPMENTS {
    Int id PK
    Int contractId
    Int factoryId
    Int driverId
    Int vehicleId
    enum status
    DateTime plannedDate
    DateTime pickedUpAt
    DateTime deliveredAt
    Decimal transportCost
    Int createdById
    DateTime createdAt
    Decimal diffKg
    Decimal diffPct
    Boolean withinTolerance
    Boolean flagged
    Decimal payableKg
    enum payableBasis
    String payableReason
  }
  WEIGH_SLIPS {
    Int id PK
    Int supplierShipmentId
    enum side
    Decimal weightKg
    Decimal grossKg
    Decimal tareKg
    String signedByName
    String signedByRole
    String slipNumber
    String fileUrl
    Int createdById
    DateTime createdAt
  }
  SUPPLIER_PAYMENTS {
    Int id PK
    Int supplierShipmentId
    Int businessUserId
    Decimal payableKg
    Decimal pricePerKg
    Decimal amountDue
    DateTime dueAt
    enum status
    DateTime paidAt
    Int paidById
    String method
    String reference
    DateTime createdAt
  }
  ALERT_STATES {
    Int id PK
    String rule
    String subjectKey
    DateTime activeSince
    DateTime createdAt
    DateTime updatedAt
  }
  ALERT_SETTINGS {
    String rule PK
    Boolean enabled
    Decimal threshold
    DateTime updatedAt
  }
```
