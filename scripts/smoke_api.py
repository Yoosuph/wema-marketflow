#!/usr/bin/env python3
"""Run the deterministic MarketFlow API journey using only the standard library."""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import uuid
from dataclasses import dataclass, field
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


DEFAULT_BASE_URL = "http://127.0.0.1:8000"
API_PREFIX = "/api/v1"
MERCHANT_ID = "mer_amara"


class SmokeFailure(RuntimeError):
    pass


def require(condition: bool, message: str) -> None:
    if not condition:
        raise SmokeFailure(message)


def mapping(value: Any, label: str) -> dict[str, Any]:
    require(isinstance(value, dict), f"{label} must be a JSON object.")
    return value


def sequence(value: Any, label: str) -> list[Any]:
    require(isinstance(value, list), f"{label} must be a JSON array.")
    return value


def new_key(label: str) -> str:
    return f"smoke-{label}-{uuid.uuid4().hex}"


def normalize_origin(value: str) -> str:
    origin = value.rstrip("/")
    if origin.endswith(API_PREFIX):
        origin = origin[: -len(API_PREFIX)]
    require(
        origin.startswith(("http://", "https://")),
        "--base-url must start with http:// or https://.",
    )
    return origin


@dataclass
class Audit:
    gaps: list[str] = field(default_factory=list)

    def check(self, condition: bool, message: str) -> None:
        if condition:
            return
        self.gaps.append(message)
        print(f"[gap] {message}")


class Client:
    def __init__(self, origin: str, timeout: float, verbose: bool) -> None:
        self.origin = normalize_origin(origin)
        self.timeout = timeout
        self.verbose = verbose

    def request(
        self,
        method: str,
        path: str,
        *,
        payload: dict[str, Any] | None = None,
        idempotency_key: str | None = None,
        actor_role: str = "merchant",
        expected: tuple[int, ...] = (200,),
        api: bool = True,
    ) -> Any:
        prefix = API_PREFIX if api else ""
        url = f"{self.origin}{prefix}{path}"
        body = None
        headers = {
            "Accept": "application/json",
            "User-Agent": "MarketFlow-API-Smoke/1.0",
            "X-Actor-Role": actor_role,
        }
        if payload is not None:
            body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if idempotency_key is not None:
            headers["Idempotency-Key"] = idempotency_key

        request = Request(url, data=body, headers=headers, method=method)
        try:
            with urlopen(request, timeout=self.timeout) as response:
                status = response.status
                raw = response.read()
        except HTTPError as error:
            raw = error.read()
            detail = self._decode(raw)
            raise SmokeFailure(
                f"{method} {path} returned {error.code}: "
                f"{self._error_message(detail)}"
            ) from error
        except URLError as error:
            raise SmokeFailure(
                f"{method} {path} could not reach {url}: {error.reason}"
            ) from error

        if status not in expected:
            raise SmokeFailure(
                f"{method} {path} returned {status}; expected {expected}."
            )
        value = self._decode(raw)
        if isinstance(value, dict) and "data" in value:
            value = value["data"]
        if self.verbose:
            print(
                f"      {method} {path} -> {status}\n"
                f"{json.dumps(value, indent=2, sort_keys=True)}"
            )
        return value

    @staticmethod
    def _decode(raw: bytes) -> Any:
        if not raw:
            return None
        try:
            return json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as error:
            raise SmokeFailure("API response was not valid UTF-8 JSON.") from error

    @staticmethod
    def _error_message(value: Any) -> str:
        if not isinstance(value, dict):
            return repr(value)
        detail = value.get("detail", value)
        if isinstance(detail, dict):
            code = detail.get("code")
            message = detail.get("message")
            return f"{code}: {message}" if code else str(message or detail)
        return str(detail)


def simulated(
    value: dict[str, Any],
    label: str,
) -> None:
    meta = mapping(value.get("meta"), f"{label}.meta")
    require(
        meta.get("mode") == "simulated",
        f"{label} must declare meta.mode=simulated.",
    )
    require(
        meta.get("productionConnection") is False,
        f"{label} must declare meta.productionConnection=false.",
    )


def choose_catalogue_line(
    catalogue: dict[str, Any],
    *,
    quantity_offset: int = 0,
) -> tuple[dict[str, Any], dict[str, Any], int]:
    items = [
        mapping(item, "catalogue item")
        for item in sequence(catalogue.get("items"), "catalogue.items")
        if isinstance(item, dict) and item.get("stockStatus") != "out_of_stock"
    ]
    require(items, "Catalogue must contain an available approved health SKU.")
    item = max(items, key=lambda candidate: float(candidate["unitPrice"]))

    suppliers = {
        supplier["id"]: mapping(supplier, "catalogue supplier")
        for supplier in sequence(catalogue.get("suppliers"), "catalogue.suppliers")
        if isinstance(supplier, dict) and "id" in supplier
    }
    supplier = suppliers.get(item.get("supplierId"))
    require(supplier is not None, "Selected SKU must reference an approved supplier.")

    unit_price = float(item["unitPrice"])
    minimum_order = float(supplier["minimumOrder"])
    minimum_quantity = int(item["minimumQuantity"])
    maximum_quantity = int(item["maximumQuantity"])
    quantity = max(
        minimum_quantity,
        math.ceil(minimum_order / unit_price),
    )
    quantity = min(quantity + quantity_offset, maximum_quantity)
    require(
        unit_price * quantity >= minimum_order,
        "No single approved SKU can satisfy the supplier minimum.",
    )
    return item, supplier, quantity


def assert_order_status(order: Any, expected: str, step: str) -> dict[str, Any]:
    order_object = mapping(order, step)
    require(
        order_object.get("status") == expected,
        f"{step} expected {expected}, got {order_object.get('status')!r}.",
    )
    simulated(order_object, step)
    return order_object


def run(client: Client, audit: Audit) -> None:
    print("[1/12] Health and demo mode")
    health = mapping(
        client.request("GET", "/health", api=False),
        "health",
    )
    require(health.get("status") == "ok", "Health status must be ok.")
    require(health.get("database") == "reachable", "Database must be reachable.")
    require(health.get("demoMode") is True, "API must run in demo mode.")

    print("[2/12] Deterministic reset and seed")
    reset = client.request(
        "POST",
        "/demo/reset",
        payload={},
        idempotency_key=new_key("reset"),
        expected=(200, 201, 204),
    )
    if isinstance(reset, dict) and reset.get("meta") is not None:
        simulated(reset, "demo reset")

    profile = mapping(
        client.request("GET", f"/merchants/{MERCHANT_ID}"),
        "merchant profile",
    )
    simulated(profile, "merchant profile")
    require(profile.get("id") == MERCHANT_ID, "Seeded merchant ID is missing.")
    health_description = " ".join(
        str(profile.get(key, ""))
        for key in ("businessName", "businessType", "marketName")
    ).lower()
    require(
        "ppmv" in health_description
        or "pharmacy" in health_description
        or "medicine" in health_description,
        "Seeded merchant must be an essential-health retailer.",
    )
    require(
        profile.get("kycStatus") == "verified",
        "Seeded merchant must have simulated verified KYC.",
    )

    print("[3/12] Merchant overview, pocket controls, and seed history")
    overview = mapping(
        client.request("GET", f"/merchants/{MERCHANT_ID}/overview"),
        "merchant overview",
    )
    simulated(overview, "merchant overview")
    sequence(overview.get("recentActivity"), "overview.recentActivity")

    pocket = mapping(
        client.request("GET", f"/merchants/{MERCHANT_ID}/pocket"),
        "restock pocket",
    )
    simulated(pocket, "restock pocket")
    reserve = mapping(pocket.get("autoReserve"), "pocket.autoReserve")
    if reserve.get("enabled"):
        require(
            reserve.get("percentage") in (2, 3, 4, 5),
            "Enabled reserve percentage must be between 2% and 5%.",
        )
    require(
        reserve.get("scope") == "qualifying_business_receipts_only",
        "Reserve scope must exclude household and external receipts.",
    )

    seeded_orders = mapping(
        client.request("GET", f"/orders?merchantId={MERCHANT_ID}"),
        "seeded order list",
    )
    simulated(seeded_orders, "seeded order list")
    require(
        len(sequence(seeded_orders.get("items"), "seeded orders.items")) >= 3,
        "Reset must restore seeded trade history.",
    )

    catalogue = mapping(client.request("GET", "/catalogue"), "catalogue")
    simulated(catalogue, "catalogue")
    scope_notice = str(catalogue.get("scopeNotice", "")).lower()
    require(
        "patient" in scope_notice and "prescription" in scope_notice,
        "Health catalogue must state its patient/prescription data boundary.",
    )
    item, supplier, quantity = choose_catalogue_line(catalogue)

    print("[4/12] Create and idempotently replay an order")
    create_payload = {
        "merchantId": MERCHANT_ID,
        "supplierId": supplier["id"],
        "items": [{"skuId": item["id"], "quantity": quantity}],
        "fulfillmentMethod": "cluster_delivery",
    }
    create_key = new_key("create-order")
    created = assert_order_status(
        client.request(
            "POST",
            "/orders",
            payload=create_payload,
            idempotency_key=create_key,
            expected=(201,),
        ),
        "DRAFT",
        "created order",
    )
    replayed = mapping(
        client.request(
            "POST",
            "/orders",
            payload=create_payload,
            idempotency_key=create_key,
            expected=(201,),
        ),
        "replayed order",
    )
    require(
        replayed.get("id") == created.get("id"),
        "Idempotent order replay must return the original order.",
    )
    order_id = str(created["id"])

    print("[5/12] Submit and fund from Wema settlement balance")
    submitted = assert_order_status(
        client.request(
            "POST",
            f"/orders/{order_id}/submit",
            idempotency_key=new_key("submit"),
        ),
        "AWAITING_FUNDING",
        "submitted order",
    )
    total = submitted["totals"]["total"]
    require(
        isinstance(total, (int, float)) and total > 0,
        "Submitted order must have a positive total.",
    )
    funded = assert_order_status(
        client.request(
            "POST",
            f"/orders/{order_id}/fund",
            payload={
                "fundingSource": "settlement_balance",
                "pocketAmount": 0,
                "settlementAmount": total,
            },
            idempotency_key=new_key("fund"),
        ),
        "FUNDED",
        "funded order",
    )
    labels = {
        str(event.get("label", "")).lower()
        for event in sequence(funded.get("timeline"), "funded order timeline")
        if isinstance(event, dict)
    }
    audit.check(
        not any("supplier paid" in label for label in labels),
        "Pay-now funding is labelled as supplier payment before delivery confirmation.",
    )
    audit.check(
        funded.get("funding", {}).get("topUpAmount") == 0,
        "Settlement-balance funding is exposed as a supplier-paid top-up.",
    )

    print("[6/12] Dispatch and retrieve the simulated delivery code")
    dispatched = assert_order_status(
        client.request(
            "POST",
            f"/orders/{order_id}/dispatch",
            payload={},
            idempotency_key=new_key("dispatch"),
            actor_role="supplier",
        ),
        "DISPATCHED",
        "dispatched order",
    )
    require(
        dispatched.get("deliveryOtpAvailable") is True,
        "Dispatched order must expose demo OTP availability.",
    )
    otp_response = mapping(
        client.request("GET", f"/orders/{order_id}/demo-delivery-otp"),
        "demo delivery OTP",
    )
    simulated(otp_response, "demo delivery OTP")
    otp = str(otp_response.get("deliveryOtp", ""))
    require(len(otp) == 6 and otp.isdigit(), "Demo delivery OTP must be six digits.")

    print("[7/12] Confirm delivery, then verify all three proofs")
    delivered = assert_order_status(
        client.request(
            "POST",
            f"/orders/{order_id}/confirm-delivery",
            payload={"otp": otp},
            idempotency_key=new_key("delivery"),
        ),
        "DELIVERED",
        "delivered order",
    )
    require(
        not any(
            isinstance(event, dict)
            and event.get("status") == "VERIFIED"
            and event.get("occurredAt") is not None
            for event in sequence(delivered.get("timeline"), "delivery timeline")
        ),
        "Delivery confirmation must not create a trade record by itself.",
    )
    trade_record = mapping(
        client.request(
            "POST",
            f"/orders/{order_id}/verify",
            idempotency_key=new_key("verify"),
            actor_role="wema_ops",
        ),
        "trade record",
    )
    simulated(trade_record, "trade record")
    require(
        set(sequence(trade_record.get("evidence"), "trade record evidence"))
        == {"invoice", "settlement", "delivery"},
        "Verified trade must expose invoice, settlement, and delivery evidence.",
    )
    require(
        all(
            trade_record.get(key)
            for key in (
                "invoiceReference",
                "settlementReference",
                "deliveryReference",
            )
        ),
        "Every verified proof must have a reference.",
    )
    assert_order_status(
        client.request("GET", f"/orders/{order_id}"),
        "VERIFIED",
        "verified order",
    )

    print("[8/12] Create a second approved invoice and inspect four-cap eligibility")
    credit_item, credit_supplier, credit_quantity = choose_catalogue_line(
        catalogue,
        quantity_offset=1,
    )
    credit_order = assert_order_status(
        client.request(
            "POST",
            "/orders",
            payload={
                "merchantId": MERCHANT_ID,
                "supplierId": credit_supplier["id"],
                "items": [
                    {
                        "skuId": credit_item["id"],
                        "quantity": credit_quantity,
                    }
                ],
                "fulfillmentMethod": "cluster_delivery",
            },
            idempotency_key=new_key("credit-order"),
            expected=(201,),
        ),
        "DRAFT",
        "credit order",
    )
    credit_order_id = str(credit_order["id"])
    credit_order = assert_order_status(
        client.request(
            "POST",
            f"/orders/{credit_order_id}/submit",
            idempotency_key=new_key("credit-submit"),
        ),
        "AWAITING_FUNDING",
        "submitted credit order",
    )
    decision = mapping(
        client.request("GET", f"/merchants/{MERCHANT_ID}/eligibility"),
        "eligibility decision",
    )
    require(
        decision.get("status") == "ELIGIBLE",
        f"Golden-path merchant must be eligible, got {decision.get('status')!r}.",
    )
    audit.check(
        int(decision.get("requiredCycles", 0)) >= 6,
        "Credit unlocks before the specified 6-8 verified fulfilment cycles.",
    )
    inputs = sequence(decision.get("inputs"), "eligibility inputs")
    input_labels = {
        str(value.get("label", "")).lower()
        for value in inputs
        if isinstance(value, dict)
    }
    for expected_label in (
        "25% trailing-inflow cap",
        "15% expected-receipts cap",
        "70% approved-invoice cap",
        "hard product cap",
    ):
        require(
            expected_label in input_labels,
            f"Eligibility must disclose {expected_label}.",
        )
    audit.check(
        not any(
            "60_days" in str(value.get("source", "")).lower()
            for value in inputs
            if isinstance(value, dict)
        ),
        "Eligibility uses a 60-day inflow window instead of trailing 90 days.",
    )
    limit_amount = int(decision.get("limitAmount", 0))
    invoice_total = int(credit_order["totals"]["total"])
    require(limit_amount > 0, "Four-cap eligibility must produce a positive limit.")
    principal = min(limit_amount, invoice_total - 1_000)
    contribution = invoice_total - principal
    require(principal > 0 and contribution >= 0, "Offer split is not viable.")

    print("[9/12] Create and accept a supplier-paid offer")
    offer = mapping(
        client.request(
            "POST",
            f"/orders/{credit_order_id}/credit-offers",
            payload={
                "requestedPrincipal": principal,
                "pocketContribution": contribution,
            },
            idempotency_key=new_key("offer"),
            expected=(201,),
        ),
        "credit offer",
    )
    simulated(offer, "credit offer")
    require(offer.get("status") == "OFFERED", "New offer must be OFFERED.")
    accepted = mapping(
        client.request(
            "POST",
            f"/credit-offers/{offer['id']}/accept",
            payload={
                "acceptTerms": True,
                "authorizationReference": "DEMO-SEPARATE-MANDATE-SMOKE",
            },
            idempotency_key=new_key("accept-offer"),
        ),
        "accepted offer",
    )
    simulated(accepted, "accepted offer")
    require(
        accepted.get("status") == "ACCEPTED",
        "Accepted offer must remain ACCEPTED until delivery is verified.",
    )
    require(
        accepted.get("supplierPayment") is None
        and accepted.get("supplierPaidAt") is None,
        "Offer acceptance must not claim supplier payment before delivery.",
    )
    require(
        accepted.get("facilityReference"),
        "Accepted offer must expose a facility reference.",
    )
    require(
        accepted.get("repaymentMandateReference")
        == "DEMO-SEPARATE-MANDATE-SMOKE"
        and accepted.get("repaymentMandateAcceptedAt") is not None,
        "Offer acceptance must persist the separate repayment mandate.",
    )
    audit.check(
        int(accepted.get("receiptRepaymentPercentage", 0)) <= 15,
        "Receipt repayment mandate exceeds the 15% affordability ceiling.",
    )
    audit.check(
        "apr" in {key.lower() for key in accepted}
        or "effectiveannualrate" in {key.lower() for key in accepted},
        "Offer response omits APR/effective annual rate disclosure.",
    )

    credit_order_funded = assert_order_status(
        client.request("GET", f"/orders/{credit_order_id}"),
        "FUNDED",
        "accepted credit order",
    )
    require(
        credit_order_funded.get("funding", {}).get("topUpAmount") == principal,
        "Credit-funded order must expose only the approved principal as top-up.",
    )
    assert_order_status(
        client.request(
            "POST",
            f"/orders/{credit_order_id}/dispatch",
            payload={},
            idempotency_key=new_key("credit-dispatch"),
            actor_role="supplier",
        ),
        "DISPATCHED",
        "dispatched credit order",
    )
    credit_otp_response = mapping(
        client.request(
            "GET",
            f"/orders/{credit_order_id}/demo-delivery-otp",
        ),
        "credit order demo delivery OTP",
    )
    simulated(credit_otp_response, "credit order demo delivery OTP")
    credit_otp = str(credit_otp_response.get("deliveryOtp", ""))
    require(
        len(credit_otp) == 6 and credit_otp.isdigit(),
        "Credit order demo delivery OTP must be six digits.",
    )
    assert_order_status(
        client.request(
            "POST",
            f"/orders/{credit_order_id}/confirm-delivery",
            payload={"otp": credit_otp},
            idempotency_key=new_key("credit-delivery"),
        ),
        "DELIVERED",
        "delivered credit order",
    )
    credit_trade = mapping(
        client.request(
            "POST",
            f"/orders/{credit_order_id}/verify",
            idempotency_key=new_key("credit-verify"),
            actor_role="wema_ops",
        ),
        "credit trade record",
    )
    simulated(credit_trade, "credit trade record")
    require(
        set(sequence(credit_trade.get("evidence"), "credit trade evidence"))
        == {"invoice", "settlement", "delivery"},
        "Credit order verification must match all three proofs.",
    )
    active_offer = mapping(
        client.request("GET", f"/credit-offers/{offer['id']}"),
        "active offer",
    )
    simulated(active_offer, "active offer")
    require(
        active_offer.get("status") == "ACTIVE",
        "Verified credit order must activate the accepted facility.",
    )
    require(
        active_offer.get("supplierPaidAt") is not None,
        "Verified credit order must record simulated supplier settlement time.",
    )
    accepted_outstanding = float(active_offer["outstanding"])

    print("[10/12] Post a qualifying receipt")
    receipt = mapping(
        client.request(
            "POST",
            "/receipts",
            payload={
                "merchantId": MERCHANT_ID,
                "externalReference": f"SMOKE-CORE-{uuid.uuid4().hex[:12]}",
                "amount": 50_000,
                "source": "wema_settlement",
                "businessPurpose": True,
            },
            idempotency_key=new_key("receipt"),
            actor_role="wema_ops",
            expected=(201,),
        ),
        "qualifying receipt",
    )
    simulated(receipt, "qualifying receipt")
    require(receipt.get("qualifying") is True, "Business receipt must qualify.")
    require(receipt.get("status") == "posted", "Receipt must be posted.")
    allocation = mapping(receipt.get("allocation"), "receipt allocation")
    require(
        float(allocation.get("repayment", 0)) > 0,
        "Active facility must receive a capped repayment.",
    )
    require(
        float(allocation.get("reserve", 0)) >= 0,
        "Reserve allocation cannot be negative.",
    )
    after_receipt = mapping(
        client.request("GET", f"/credit-offers/{offer['id']}"),
        "offer after receipt",
    )
    require(
        float(after_receipt["outstanding"]) < accepted_outstanding,
        "Qualifying receipt must reduce facility outstanding.",
    )

    print("[11/12] Reverse once, replay safely, and restore the facility")
    reverse_payload = {"reason": "Deterministic API smoke reversal"}
    reversal_key = new_key("receipt-reversal")
    reversed_receipt = mapping(
        client.request(
            "POST",
            f"/receipts/{receipt['id']}/reverse",
            payload=reverse_payload,
            idempotency_key=reversal_key,
            actor_role="wema_ops",
        ),
        "reversed receipt",
    )
    require(
        reversed_receipt.get("status") == "reversed",
        "Receipt must be marked reversed.",
    )
    replayed_reversal = mapping(
        client.request(
            "POST",
            f"/receipts/{receipt['id']}/reverse",
            payload=reverse_payload,
            idempotency_key=reversal_key,
            actor_role="wema_ops",
        ),
        "replayed reversal",
    )
    require(
        replayed_reversal.get("id") == reversed_receipt.get("id"),
        "Reversal replay must return the original result.",
    )
    after_reversal = mapping(
        client.request("GET", f"/credit-offers/{offer['id']}"),
        "offer after reversal",
    )
    require(
        float(after_reversal["outstanding"]) == accepted_outstanding,
        "Receipt reversal must restore facility outstanding exactly.",
    )

    print("[12/12] Reconciliation proves balanced shadow-ledger events")
    operations = mapping(
        client.request(
            "GET",
            "/operations/summary",
            actor_role="wema_ops",
        ),
        "operations summary",
    )
    simulated(operations, "operations summary")
    reconciliations = sequence(
        operations.get("reconciliations"),
        "operations reconciliations",
    )
    require(reconciliations, "Operations response must expose reconciliation rows.")
    failures = [
        row
        for row in reconciliations
        if isinstance(row, dict)
        and (
            row.get("ledgerState") != "debits_equal_credits"
            or row.get("status") != "matched"
        )
    ]
    require(
        not failures,
        f"Every recent shadow-ledger event must balance; failures={failures!r}.",
    )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Exercise the complete simulated MarketFlow order, offer, receipt, "
            "reversal, and reconciliation journey."
        )
    )
    parser.add_argument(
        "--base-url",
        default=os.environ.get("MARKETFLOW_BASE_URL", DEFAULT_BASE_URL),
        help=(
            "API origin, optionally ending in /api/v1 "
            f"(default: {DEFAULT_BASE_URL})."
        ),
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=10.0,
        help="Per-request timeout in seconds (default: 10).",
    )
    parser.add_argument(
        "--verbose",
        action="store_true",
        help="Print every JSON response.",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Exit non-zero for product-contract gaps as well as smoke failures.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    client = Client(args.base_url, args.timeout, args.verbose)
    audit = Audit()
    try:
        run(client, audit)
    except SmokeFailure as error:
        print(f"\n[FAIL] {error}", file=sys.stderr)
        return 1

    if audit.gaps:
        print("\nWorkflow passed with product-contract gaps:")
        for gap in audit.gaps:
            print(f"  - {gap}")
        if args.strict:
            print("[FAIL] Strict contract mode found gaps.", file=sys.stderr)
            return 1
    print("\n[PASS] MarketFlow API smoke journey completed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
