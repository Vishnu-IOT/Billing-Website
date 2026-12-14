# Offers and Promotions Workflow

The current frontend includes an **Offers** page for regular offer setup. Offer
eligibility and final pricing are still validated by the backend at POS
checkout. Campaign endpoints exist in the backend, but campaign setup is not
exposed as a page in the current frontend navigation.

## Create or edit an offer

1. Open **Offers** from the navigation and click **New offer**.
2. Enter an offer name and choose an offer type:
   `BUY_X_GET_Y_FREE`, `BUY_X_GET_Y_FREE_FIXED`, `BUY_N_GET_M_FREE`,
   `PERCENTAGE_DISCOUNT`, `FLAT_DISCOUNT`, `SPECIAL_PRICE`, or `FREE_GIFT`.
3. Choose whether it applies to a product or category, then select the target.
   For a product offer, optionally select eligible batches. Leaving batches
   empty means there is no batch restriction.
4. Fill the fields shown for the selected type. Quantity offers ask for paid
   and free quantities; a free-gift offer asks for its qualifying quantity,
   gift quantity, and gift product; discount and special-price offers ask for
   their corresponding amount.
5. Choose the eligible bill type (`Both`, `B2C`, or `B2B`), priority, optional
   start/end dates, and whether the offer should be active immediately.
6. Click **Create offer**. To modify an existing offer, click its edit action
   and choose **Save changes**.

The form checks required target and type-specific values and prevents an end
date earlier than the start date. The backend remains authoritative for
additional validation and checkout eligibility.

## Manage an existing offer

- Search by offer name, target product/category, or offer type.
- Click **Refresh** to reload the list.
- Click **Activate** or **Deactivate** to change whether checkout may use it.
- Click **Archive** and confirm to remove it from active offer management.
  Archiving does not rewrite saved sale history.

## Use an offer at checkout

1. In POS, add the qualifying catalog product and choose the correct batch
   when batch allocation is required.
2. Enter the paid quantity. Do not manually add free quantities that the offer
   should provide.
3. Review the offer preview shown on the cart line. The preview is indicative;
   the backend rechecks eligibility and final totals when saving the sale.
4. Complete checkout and verify the saved invoice/receipt contains the
   promotion result.

An offer may not apply if it is inactive, outside its date range, for another
bill type, targets another product/category/batch, or its quantity threshold
is not met. If the saved sale does not show the expected offer, verify those
conditions and the backend response rather than editing the cart or sale
payload manually.

## Implementation references

- Frontend offer list and form: `src/features/promotions/Offers.js`
- Frontend offer requests and POS preview: `src/api/promotions.js`
- Backend offer and campaign routes: `routes/promotionRoutes.js`
- Backend offer validation and promotion application:
  `mysql-controllers/promotionController.js`
