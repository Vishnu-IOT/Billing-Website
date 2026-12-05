import React from "react";

const controlStyle = {
  minHeight: 40,
  border: "1px solid #cbd5e1",
  borderRadius: 9,
  padding: "0 12px",
  background: "#fff",
  color: "#0f172a",
  fontSize: 13,
  boxSizing: "border-box",
};

export default function InventoryTableToolbar({
  search,
  onSearchChange,
  searchPlaceholder = "Search",
  resultCount,
  totalCount,
  onReset,
  children,
}) {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 10,
        padding: 14,
        border: "1px solid #e2e8f0",
        borderRadius: 12,
        background: "#fff",
      }}
    >
      <label style={{ position: "relative", flex: "1 1 240px", minWidth: 190 }}>
        <span
          aria-hidden="true"
          style={{
            position: "absolute",
            left: 12,
            top: "50%",
            transform: "translateY(-50%)",
            color: "#64748b",
          }}
        >
          ⌕
        </span>
        <input
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          style={{ ...controlStyle, width: "100%", paddingLeft: 34 }}
        />
      </label>
      {children}
      {(resultCount !== undefined || onReset) && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginLeft: "auto",
            color: "#64748b",
            fontSize: 12,
            whiteSpace: "nowrap",
          }}
        >
          {resultCount !== undefined && (
            <span>
              Showing <strong style={{ color: "#334155" }}>{resultCount}</strong>
              {totalCount !== undefined && ` of ${totalCount}`}
            </span>
          )}
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              style={{
                ...controlStyle,
                minHeight: 34,
                padding: "0 10px",
                cursor: "pointer",
                fontWeight: 600,
              }}
            >
              Reset
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export { controlStyle as inventoryFilterControlStyle };
